import { createClient } from '@supabase/supabase-js'

// The anon key is safe in the browser: RLS decides what it can do.
// The service_role key must never appear in frontend code.
export const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_ANON_KEY,
)

// Supabase returns { data, error } instead of throwing. This unwraps that, so
// pages can use one try/catch (or useFetch) for every failure.
export async function unwrap(request) {
  const { data, error, count } = await request
  if (error) throw error
  return count === undefined || count === null ? data : { data, count }
}

// Calls a route of the qpay Edge Function (supabase/functions/qpay).
async function callQpay(route, body) {
  const { data, error } = await supabase.functions.invoke(`qpay/${route}`, { body })
  if (error) {
    // Non-2xx: the function's own Mongolian message is in the response body.
    const details = await error.context?.json?.().catch(() => null)
    throw new Error(details?.error ?? 'Төлбөрийн систем түр ажиллахгүй байна.')
  }
  return data
}

// Turns the cart into an order with a QPay invoice. Returns the new order's id;
// the order page shows the QR code.
export async function createInvoice(shipping) {
  const { orderId } = await callQpay('invoice', { shipping })
  return orderId
}

// Asks the server to check with QPay whether the order is paid. Returns the
// order's status. The browser cannot mark anything paid itself.
export async function checkPayment(orderId) {
  const { status } = await callQpay('check', { orderId })
  return status
}
