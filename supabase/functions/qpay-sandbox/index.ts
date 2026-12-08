// QPay simulator: a stand-in for merchant-sandbox.qpay.mn. No money moves.
//
// QPay does not publish sandbox credentials, so this function answers the same
// Merchant API v2 calls the shop's qpay function makes:
//
//   POST /qpay-sandbox/v2/auth/token      Basic client_id:client_secret -> access token
//   POST /qpay-sandbox/v2/invoice         create an invoice, returns a QR code
//   POST /qpay-sandbox/v2/payment/check   is the invoice paid?
//
// and plays the customer's bank app, from the site's /qpay-sandbox/:id page:
//
//   GET  /qpay-sandbox/pay/:invoiceId     what the invoice is for (public)
//   POST /qpay-sandbox/pay/:invoiceId     "pay" it, then call the shop's callback like QPay does
//
// To use it, set the secret QPAY_BASE_URL to
//   https://<project-ref>.supabase.co/functions/v1/qpay-sandbox/v2
// To switch to real QPay, point QPAY_BASE_URL at https://merchant-sandbox.qpay.mn/v2
// (or merchant.qpay.mn) and set the client id, secret and invoice code QPay gives you.
import { createClient } from 'npm:@supabase/supabase-js@2'
import QRCode from 'npm:qrcode@1.5.4'

const SITE_URL = Deno.env.get('SITE_URL') ?? 'https://maison-erdene.vercel.app'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })

// The simulator's invoices live in qpay_sandbox_invoices, which only the
// service_role can touch (RLS on, no policies).
const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// ---------------------------------------------------------------------------
// The QPay API, as the shop's server sees it
// ---------------------------------------------------------------------------

// Same check QPay makes: the Basic header must carry this merchant's client id
// and secret. Both functions read the same project secrets, so they agree.
function issueToken(req: Request) {
  const expected = btoa(`${Deno.env.get('QPAY_CLIENT_ID') ?? ''}:${Deno.env.get('QPAY_CLIENT_SECRET') ?? ''}`)
  if (req.headers.get('Authorization') !== `Basic ${expected}`) {
    return json({ error: 'AUTHENTICATION_FAILED' }, 401)
  }
  return json({
    token_type: 'bearer',
    access_token: `sim_${crypto.randomUUID()}`,
    expires_in: Math.floor(Date.now() / 1000) + 3600,
  })
}

// Every other API call needs the token from /auth/token, as with QPay.
const hasToken = (req: Request) => (req.headers.get('Authorization') ?? '').startsWith('Bearer sim_')

async function createInvoice(req: Request) {
  const body = await req.json().catch(() => null)
  const amount = Number(body?.amount)
  if (!body?.sender_invoice_no || !body?.callback_url || !(amount > 0)) {
    return json({ error: 'INVALID_REQUEST' }, 400)
  }

  const { data: invoice, error } = await admin
    .from('qpay_sandbox_invoices')
    .insert({
      sender_invoice_no: String(body.sender_invoice_no),
      description: String(body.invoice_description ?? ''),
      amount,
      callback_url: String(body.callback_url),
    })
    .select('invoice_id')
    .single()
  if (error) throw error

  // A real QPay QR holds payment data for bank apps. This one holds the
  // simulator's pay page, so scanning it with a phone camera opens that page.
  const payUrl = `${SITE_URL}/qpay-sandbox/${invoice.invoice_id}`
  const qrDataUrl: string = await QRCode.toDataURL(payUrl, { margin: 1, width: 320 })

  // Same response shape as QPay's POST /v2/invoice.
  return json({
    invoice_id: invoice.invoice_id,
    qr_text: payUrl,
    qr_image: qrDataUrl.replace(/^data:image\/png;base64,/, ''),
    qPay_shortUrl: payUrl,
    urls: [
      {
        name: 'QPay simulator',
        description: 'Туршилтын төлбөр',
        logo: `${SITE_URL}/favicon.svg`,
        link: payUrl,
      },
    ],
  })
}

async function checkPayment(req: Request) {
  const body = await req.json().catch(() => null)
  if (body?.object_type !== 'INVOICE' || !UUID.test(String(body?.object_id))) {
    return json({ error: 'INVALID_REQUEST' }, 400)
  }

  const { data: invoice } = await admin
    .from('qpay_sandbox_invoices')
    .select('status, amount, payment_id, paid_at')
    .eq('invoice_id', body.object_id)
    .maybeSingle()
  if (!invoice) return json({ error: 'INVOICE_NOTFOUND' }, 404)

  // Same response shape as QPay's POST /v2/payment/check.
  if (invoice.status !== 'PAID') return json({ count: 0, paid_amount: 0, rows: [] })
  return json({
    count: 1,
    paid_amount: Number(invoice.amount),
    rows: [
      {
        payment_id: invoice.payment_id,
        payment_status: 'PAID',
        payment_date: invoice.paid_at,
        payment_amount: String(invoice.amount),
        payment_currency: 'MNT',
        payment_wallet: 'QPay simulator',
        transaction_type: 'P2P',
      },
    ],
  })
}

// ---------------------------------------------------------------------------
// The customer's side: the site's /qpay-sandbox/:id page
// ---------------------------------------------------------------------------

async function showInvoice(invoiceId: string) {
  const { data: invoice } = await admin
    .from('qpay_sandbox_invoices')
    .select('sender_invoice_no, description, amount, status, created_at')
    .eq('invoice_id', invoiceId)
    .maybeSingle()
  if (!invoice) return json({ error: 'Нэхэмжлэх олдсонгүй.' }, 404)
  return json(invoice)
}

async function payInvoice(invoiceId: string) {
  // Only an OPEN invoice changes, in one statement, so pressing "pay" twice
  // (or on two phones) still pays once.
  const { data: invoice, error } = await admin
    .from('qpay_sandbox_invoices')
    .update({ status: 'PAID', payment_id: crypto.randomUUID(), paid_at: new Date().toISOString() })
    .eq('invoice_id', invoiceId)
    .eq('status', 'OPEN')
    .select('callback_url')
    .maybeSingle()
  if (error) throw error
  if (!invoice) return json({ error: 'Энэ нэхэмжлэх аль хэдийн төлөгдсөн эсвэл байхгүй байна.' }, 409)

  // Like QPay: tell the shop through the callback URL it gave with the invoice.
  // The shop then asks /v2/payment/check before it believes anything.
  let callbackStatus = 0
  try {
    const response = await fetch(invoice.callback_url, { signal: AbortSignal.timeout(15_000) })
    callbackStatus = response.status
  } catch (callbackError) {
    console.error('Callback failed', invoiceId, callbackError)
  }
  return json({ status: 'PAID', callbackStatus })
}

// ---------------------------------------------------------------------------

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })

  // e.g. /qpay-sandbox/v2/auth/token -> v2/auth/token
  const path = new URL(req.url).pathname.split('/qpay-sandbox/')[1] ?? ''

  try {
    if (req.method === 'POST' && path === 'v2/auth/token') return issueToken(req)

    if (path.startsWith('v2/')) {
      if (!hasToken(req)) return json({ error: 'NO_CREDENTIALS' }, 401)
      if (req.method === 'POST' && path === 'v2/invoice') return await createInvoice(req)
      if (req.method === 'POST' && path === 'v2/payment/check') return await checkPayment(req)
      return json({ error: 'Not found' }, 404)
    }

    const payMatch = path.match(/^pay\/([^/]+)$/)
    if (payMatch) {
      if (!UUID.test(payMatch[1])) return json({ error: 'Нэхэмжлэх олдсонгүй.' }, 404)
      if (req.method === 'GET') return await showInvoice(payMatch[1])
      if (req.method === 'POST') return await payInvoice(payMatch[1])
    }

    return json({ error: 'Not found' }, 404)
  } catch (error) {
    console.error('qpay-sandbox error', error)
    return json({ error: 'Simulator error' }, 500)
  }
})
