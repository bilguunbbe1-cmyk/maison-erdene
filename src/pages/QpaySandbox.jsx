import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import toast from 'react-hot-toast'
import { supabase } from '../lib/supabase.js'
import { useFetch } from '../hooks/useFetch.js'
import { EmptyState, ErrorState, PageLoader } from '../components/ui.jsx'
import { formatPrice } from '../lib/format.js'

// The QPay simulator's "bank app" (supabase/functions/qpay-sandbox). The QR code
// on an order page opens this page. Pressing "pay" marks the simulator's
// invoice paid and the simulator calls the shop's callback, exactly as QPay
// would. This page never touches the order itself.
async function callSandbox(invoiceId, method) {
  const { data, error } = await supabase.functions.invoke(`qpay-sandbox/pay/${invoiceId}`, { method })
  if (error) {
    const details = await error.context?.json?.().catch(() => null)
    const failure = new Error(details?.error ?? 'Симулятор хариу өгсөнгүй.')
    failure.status = error.context?.status
    throw failure
  }
  return data
}

export default function QpaySandbox() {
  const { invoiceId } = useParams()
  const { data: invoice, loading, error, reload } = useFetch(() => callSandbox(invoiceId, 'GET'), [invoiceId])
  const [paying, setPaying] = useState(false)
  const [result, setResult] = useState(null) // { callbackStatus }

  const handlePay = async () => {
    setPaying(true)
    try {
      setResult(await callSandbox(invoiceId, 'POST'))
      toast.success('Төлбөр амжилттай!')
    } catch (payError) {
      toast.error(payError.message)
      reload()
    } finally {
      setPaying(false)
    }
  }

  if (error?.status === 404) {
    return <EmptyState title="Нэхэмжлэх олдсонгүй" text="QR код хуучирсан эсвэл буруу байна." />
  }
  if (error) return <ErrorState onRetry={reload} />
  if (loading && !invoice) return <PageLoader />

  const paid = result || invoice.status === 'PAID'
  const shopNotified = result ? result.callbackStatus === 200 : true

  return (
    <div className="container-page max-w-md py-14">
      <p className="border border-gold px-4 py-3 text-xs leading-5 text-gold-dark">
        QPay симулятор · туршилтын орчин. Жинхэнэ мөнгө шилжихгүй.
      </p>

      <section className="mt-6 border border-line p-7 text-center">
        <p className="eyebrow">Төлбөрийн нэхэмжлэх</p>
        <h1 className="mt-3 text-2xl">{invoice.description || 'Maison Erdene'}</h1>
        <p className="mt-5 text-4xl font-light">{formatPrice(invoice.amount)}</p>

        {paid ? (
          <div className="mt-8 space-y-3 text-sm" role="status">
            <p className="font-medium text-ok">✓ Төлөгдсөн</p>
            {shopNotified ? (
              <p className="text-ash">Дэлгүүрт мэдэгдлээ. Захиалгын хуудас өөрөө шинэчлэгдэнэ.</p>
            ) : (
              <p className="text-danger">
                Дэлгүүр хариу өгсөнгүй. Захиалгын хуудсанд «Төлбөр шалгах» товчийг дарна уу.
              </p>
            )}
            <Link to={`/orders/${invoice.sender_invoice_no}`} className="link inline-block text-xs">
              Захиалга руу буцах →
            </Link>
          </div>
        ) : (
          <button type="button" className="btn-primary mt-8 w-full" disabled={paying} onClick={handlePay}>
            {paying ? 'Төлж байна…' : 'Төлөх'}
          </button>
        )}
      </section>
    </div>
  )
}
