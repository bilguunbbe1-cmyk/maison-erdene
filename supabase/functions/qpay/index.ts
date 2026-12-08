// QPay payments, in one Edge Function with three routes:
//
//   POST /qpay/invoice   signed-in customer: turn the cart into an order and a QPay invoice
//   POST /qpay/check     signed-in customer: "I paid" button, asks QPay and settles the order
//   GET  /qpay/callback  QPay itself (the webhook): an invoice was paid
//
// Prices are read from the database, never from the request body.
// The service_role key and the QPay secrets live only here, as Supabase secrets:
//   QPAY_CLIENT_ID, QPAY_CLIENT_SECRET, QPAY_INVOICE_CODE, QPAY_CALLBACK_SECRET
//   QPAY_BASE_URL (optional, defaults to QPay's sandbox; point it at the
//   qpay-sandbox function to use the project's own QPay simulator)
import { createClient } from 'npm:@supabase/supabase-js@2'

const QPAY_URL = Deno.env.get('QPAY_BASE_URL') ?? 'https://merchant-sandbox.qpay.mn/v2'
const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!

// How long the bags stay reserved for an unpaid order. A database job
// (expire_pending_orders, every 5 minutes) cancels the order after that.
const ORDER_LIFETIME_MINUTES = 30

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

// This one bypasses RLS. It only writes what the customer must not control:
// the invoice details on the order, and the paid status.
const admin = createClient(SUPABASE_URL, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)

// ---------------------------------------------------------------------------
// QPay API
// ---------------------------------------------------------------------------

async function qpay(path: string, init: RequestInit) {
  const response = await fetch(`${QPAY_URL}${path}`, init)
  const text = await response.text()
  if (!response.ok) throw new Error(`QPay ${path} ${response.status}: ${text}`)
  return text ? JSON.parse(text) : null
}

// QPay signs in with the merchant's client id and secret and gives back a
// short-lived access token. Each call to this function is short-lived too, so a
// fresh token per call is simpler than caching one.
async function qpayToken(): Promise<string> {
  const basic = btoa(`${Deno.env.get('QPAY_CLIENT_ID') ?? ''}:${Deno.env.get('QPAY_CLIENT_SECRET') ?? ''}`)
  const data = await qpay('/auth/token', {
    method: 'POST',
    headers: { Authorization: `Basic ${basic}` },
  })
  return data.access_token
}

async function qpayPost(path: string, body: unknown) {
  return qpay(path, {
    method: 'POST',
    headers: { Authorization: `Bearer ${await qpayToken()}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

// Asks QPay itself whether the invoice is paid. This is the only proof that
// counts: anyone can call the callback URL or press "I paid", so neither of
// those is trusted on its own.
async function settleOrder(invoiceId: string): Promise<string> {
  const data = await qpayPost('/payment/check', {
    object_type: 'INVOICE',
    object_id: invoiceId,
    offset: { page_number: 1, page_limit: 100 },
  })
  const rows: { payment_id: string; payment_status: string; payment_amount: string; payment_currency?: string }[] =
    data?.rows ?? []
  const payment = rows.find((row) => row.payment_status === 'PAID')
  if (!payment) return 'unpaid'

  // Safe to run twice for the same payment (callback and button at once):
  // payments.provider_ref is unique and an already-paid order is left alone.
  const { data: result, error } = await admin.rpc('mark_order_paid', {
    p_invoice: invoiceId,
    p_payment: String(payment.payment_id),
    p_amount: Number(payment.payment_amount),
    p_currency: String(payment.payment_currency ?? 'MNT').toLowerCase(),
  })
  if (error) throw error
  return result
}

// ---------------------------------------------------------------------------
// Routes
// ---------------------------------------------------------------------------

// QPay's callback carries no signature, so it is only a hint that something
// changed. The secret in the URL keeps strangers from making us call QPay, and
// settleOrder() checks with QPay before anything is marked paid.
async function handleCallback(url: URL) {
  if (url.searchParams.get('secret') !== Deno.env.get('QPAY_CALLBACK_SECRET')) {
    return new Response('Forbidden', { status: 403 })
  }
  const orderId = url.searchParams.get('order')
  const { data: order } = await admin
    .from('orders')
    .select('invoice_id')
    .eq('id', orderId)
    .maybeSingle()
  if (!order?.invoice_id) return new Response('Unknown order', { status: 404 })

  try {
    const result = await settleOrder(order.invoice_id)
    console.log('QPay callback', orderId, result)
    return new Response('SUCCESS')
  } catch (error) {
    // A non-2xx answer lets QPay try again later, which is what we want if the
    // database or QPay had a temporary problem.
    console.error('QPay callback failed', orderId, error)
    return new Response('Error', { status: 500 })
  }
}

// The signed-in customer, for the invoice and check routes.
async function getCustomer(req: Request) {
  // This client acts as the signed-in user, so auth.uid() and RLS apply to it.
  const userClient = createClient(SUPABASE_URL, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
  })
  // A server has no saved session, so the token is checked explicitly. Supabase
  // Auth verifies it, so a forged token gets no user.
  const token = (req.headers.get('Authorization') ?? '').replace('Bearer ', '')
  const { data: { user } } = await userClient.auth.getUser(token)
  return { user, userClient }
}

async function handleInvoice(req: Request) {
  const { user, userClient } = await getCustomer(req)
  if (!user) return json({ error: 'Нэвтэрсэн байх шаардлагатай.' }, 401)

  let body
  try {
    body = await req.json()
  } catch {
    return json({ error: 'Хүсэлт буруу байна.' }, 400)
  }

  // Checks stock, reserves it and empties the cart, all in one transaction.
  const { shipping } = body
  const { data: orderId, error: orderError } = await userClient.rpc('create_order_from_cart', {
    p_name: shipping?.name,
    p_phone: shipping?.phone,
    p_city: shipping?.city,
    p_address: shipping?.address,
    p_note: shipping?.note ?? '',
  })
  if (orderError) return json({ error: orderError.message }, 400)

  try {
    // The total comes from the order the database just priced, not from the browser.
    const { data: order, error } = await admin
      .from('orders')
      .select('total')
      .eq('id', orderId)
      .single()
    if (error) throw error

    const callbackUrl =
      `${SUPABASE_URL}/functions/v1/qpay/callback` +
      `?order=${orderId}&secret=${encodeURIComponent(Deno.env.get('QPAY_CALLBACK_SECRET') ?? '')}`

    const invoice = await qpayPost('/invoice', {
      invoice_code: Deno.env.get('QPAY_INVOICE_CODE'),
      sender_invoice_no: orderId,
      invoice_receiver_code: 'terminal',
      invoice_description: `Maison Erdene #${String(orderId).slice(0, 8)}`,
      amount: Number(order.total),
      callback_url: callbackUrl,
    })

    const { error: updateError } = await admin
      .from('orders')
      .update({
        invoice_id: invoice.invoice_id,
        qr_text: invoice.qr_text,
        qr_image: invoice.qr_image,
        payment_url: invoice.qPay_shortUrl,
        // Each bank app's deep link, so a phone user can pay without scanning.
        bank_links: (invoice.urls ?? []).map(
          ({ name, logo, link }: { name: string; logo: string; link: string }) => ({ name, logo, link }),
        ),
        expires_at: new Date(Date.now() + ORDER_LIFETIME_MINUTES * 60_000).toISOString(),
      })
      .eq('id', orderId)
    if (updateError) throw updateError

    return json({ orderId })
  } catch (error) {
    // Without an invoice this order could never be paid, so undo it now:
    // stock goes back on sale and the bags go back in the cart.
    console.error('QPay invoice failed', error)
    await admin.rpc('cancel_pending_order', { p_order: orderId, p_restore_cart: true })
    return json({ error: 'Төлбөрийн систем түр ажиллахгүй байна. Дахин оролдоно уу.' }, 502)
  }
}

async function handleCheck(req: Request) {
  const { user, userClient } = await getCustomer(req)
  if (!user) return json({ error: 'Нэвтэрсэн байх шаардлагатай.' }, 401)

  const { orderId } = await req.json().catch(() => ({}))
  // Read through the user's client, so RLS only finds the customer's own order.
  const { data: order } = await userClient
    .from('orders')
    .select('status, invoice_id')
    .eq('id', orderId)
    .maybeSingle()
  if (!order) return json({ error: 'Захиалга олдсонгүй.' }, 404)
  if (order.status !== 'pending' || !order.invoice_id) return json({ status: order.status })

  try {
    const result = await settleOrder(order.invoice_id)
    return json({ status: result === 'unpaid' ? 'pending' : 'paid' })
  } catch (error) {
    console.error('QPay check failed', orderId, error)
    return json({ error: 'Төлбөр шалгах үед алдаа гарлаа. Дахин оролдоно уу.' }, 502)
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })

  const url = new URL(req.url)
  const route = url.pathname.split('/').pop()

  if (route === 'callback') return handleCallback(url)
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405)
  if (route === 'invoice') return handleInvoice(req)
  if (route === 'check') return handleCheck(req)
  return json({ error: 'Not found' }, 404)
})
