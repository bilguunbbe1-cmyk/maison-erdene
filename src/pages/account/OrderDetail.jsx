import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import toast from 'react-hot-toast'
import { checkPayment, supabase, unwrap } from '../../lib/supabase.js'
import { useFetch } from '../../hooks/useFetch.js'
import { EmptyState, ErrorState, PageLoader, Spinner, StatusBadge } from '../../components/ui.jsx'
import { formatDate, formatPrice, mainImage, ORDER_STATUS } from '../../lib/format.js'

const STEPS = ['pending', 'paid', 'shipped', 'delivered']
const POLL_INTERVAL_MS = 4000

const fetchOrder = (id) =>
  unwrap(
    supabase
      .from('orders')
      .select(
        '*, order_items(id, product_name, unit_price, quantity, certificates(serial), product:products(slug, product_images(url, position)))',
      )
      .eq('id', id)
      .maybeSingle(),
  )

export default function OrderDetail() {
  const { id } = useParams()

  const { data: fetched, loading, error, reload } = useFetch(() => fetchOrder(id), [id])
  const [polled, setPolled] = useState(null)
  const [checking, setChecking] = useState(false)
  const order = polled ?? fetched
  const pending = order?.status === 'pending'

  // When the customer pays in their bank app, QPay calls our webhook
  // (/qpay/callback), which marks the order paid in the database. This page only
  // watches the database, so it updates by itself without the customer doing
  // anything. It stops once the order is no longer pending.
  useEffect(() => {
    if (!pending) return
    const timer = setInterval(async () => {
      if (document.hidden) return
      try {
        const latest = await fetchOrder(id)
        if (latest && latest.status !== 'pending') {
          setPolled(latest)
          if (latest.status === 'paid') toast.success('Төлбөр баталгаажлаа!')
        }
      } catch {
        // A failed check is not fatal: the next tick tries again.
      }
    }, POLL_INTERVAL_MS)
    return () => clearInterval(timer)
  }, [pending, id])

  // Fallback in case the webhook is slow: the server asks QPay directly.
  const handleCheck = async () => {
    setChecking(true)
    try {
      const status = await checkPayment(order.id)
      if (status === 'pending') {
        toast('Төлбөр хараахан орж ирээгүй байна.')
      } else {
        setPolled(await fetchOrder(id))
        if (status === 'paid') toast.success('Төлбөр баталгаажлаа!')
      }
    } catch (checkError) {
      toast.error(checkError.message)
    } finally {
      setChecking(false)
    }
  }

  if (error) return <ErrorState onRetry={reload} />
  if (loading && !order) return <PageLoader />
  if (!order) {
    return (
      <EmptyState
        title="Захиалга олдсонгүй"
        text="Энэ захиалга байхгүй эсвэл танд харах эрх алга."
        action={{ to: '/orders', label: 'Миний захиалга' }}
      />
    )
  }

  const currentStep = STEPS.indexOf(order.status)

  return (
    <div className="container-page max-w-4xl py-12">
      <Link to="/orders" className="link text-xs text-ash">← Миний захиалга</Link>
      <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-4xl">Захиалга #{order.id.slice(0, 8)}</h1>
        <StatusBadge status={order.status} />
      </div>
      <p className="mt-2 text-xs text-ash">{formatDate(order.created_at, true)}</p>

      {order.status !== 'cancelled' && (
        <ol className="mt-8 grid grid-cols-4 gap-1.5">
          {STEPS.map((step, index) => (
            <li key={step} aria-current={index === currentStep ? 'step' : undefined}>
              <div className={`h-0.5 ${index <= currentStep ? 'bg-ink' : 'bg-line'}`} />
              <p className={`mt-2 text-[11px] leading-4 ${index <= currentStep ? 'text-ink' : 'text-ash'}`}>
                {ORDER_STATUS[step].label}
              </p>
            </li>
          ))}
        </ol>
      )}

      {pending && (
        <QpayInvoice order={order} checking={checking} onCheck={handleCheck} />
      )}

      {order.status === 'cancelled' && (
        <p className="mt-8 border border-danger p-5 text-sm text-danger">
          Энэ захиалга цуцлагдсан тул цүнх дахин зарагдахаар нээгдсэн.
        </p>
      )}

      <section className="mt-10">
        <h2 className="text-2xl">Бүтээгдэхүүн</h2>
        <ul className="mt-4 divide-y divide-line border-y border-line">
          {order.order_items.map((item) => (
            <li key={item.id} className="flex gap-4 py-5">
              <Link to={`/products/${item.product?.slug ?? ''}`} className="w-20 shrink-0 bg-sand">
                {mainImage(item.product) && (
                  <img src={mainImage(item.product)} alt="" className="aspect-square w-full object-cover" />
                )}
              </Link>
              <div className="min-w-0 flex-1">
                <div className="flex justify-between gap-3">
                  <p className="text-base leading-snug">{item.product_name}</p>
                  <p className="text-sm whitespace-nowrap">{formatPrice(item.unit_price * item.quantity)}</p>
                </div>
                <p className="mt-1 text-xs text-ash">{item.quantity} ширхэг × {formatPrice(item.unit_price)}</p>
                {item.certificates.length > 0 && (
                  <ul className="mt-3 space-y-1">
                    {item.certificates.map((certificate) => (
                      <li key={certificate.serial} className="text-xs">
                        <span className="text-ash">Гэрчилгээ: </span>
                        <Link to={`/verify?serial=${certificate.serial}`} className="link font-medium break-all">
                          {certificate.serial}
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </li>
          ))}
        </ul>
        <div className="mt-5 flex items-baseline justify-between">
          <span className="text-sm">Нийт</span>
          <span className="text-2xl font-light">{formatPrice(order.total)}</span>
        </div>
      </section>

      <section className="mt-10 border border-line p-6 text-sm leading-7">
        <h2 className="mb-2 text-2xl">Хүргэлт</h2>
        <p>{order.shipping_name} · {order.shipping_phone}</p>
        <p className="text-ash">{order.shipping_city}, {order.shipping_address}</p>
        {order.note && <p className="mt-1 text-ash">Тэмдэглэл: {order.note}</p>}
      </section>
    </div>
  )
}

// The QPay invoice: a QR code to scan with any bank app, and on a phone, a
// direct link into each bank's app (you cannot scan your own screen).
function QpayInvoice({ order, checking, onCheck }) {
  const bankLinks = order.bank_links ?? []

  if (!order.qr_image) {
    return (
      <div className="mt-8 flex items-center gap-3 border border-gold p-5 text-sm" role="status">
        <Spinner />
        Нэхэмжлэхийг бэлдэж байна…
      </div>
    )
  }

  return (
    <section className="mt-8 border border-gold p-6">
      <div className="grid items-center gap-8 md:grid-cols-[220px_1fr]">
        <img
          src={`data:image/png;base64,${order.qr_image}`}
          alt="QPay төлбөрийн QR код"
          className="mx-auto aspect-square w-56 max-w-full bg-ivory"
        />
        <div className="space-y-4 text-sm leading-6">
          <h2 className="text-2xl">QPay-ээр төлөх</h2>
          <p>
            Банкны аппаа нээж QR кодыг уншуулна уу. Төлөх дүн:{' '}
            <strong className="font-medium">{formatPrice(order.total)}</strong>
          </p>
          <p className="flex items-center gap-2 text-ash" role="status">
            <Spinner />
            Төлбөр орж ирэхэд энэ хуудас автоматаар шинэчлэгдэнэ.
          </p>
          {order.expires_at && (
            <p className="text-xs text-ash">
              {formatDate(order.expires_at, true)}-аас өмнө төлөөгүй бол захиалга цуцлагдаж, цүнх таны сагсанд буцна.
            </p>
          )}
          <div className="flex flex-wrap gap-3">
            <button type="button" className="btn-primary btn-sm" disabled={checking} onClick={onCheck}>
              {checking ? 'Шалгаж байна…' : 'Төлбөр шалгах'}
            </button>
            {order.payment_url && (
              <a href={order.payment_url} target="_blank" rel="noreferrer" className="btn-outline btn-sm">
                QPay хуудас нээх
              </a>
            )}
          </div>
        </div>
      </div>

      {bankLinks.length > 0 && (
        <div className="mt-8 md:hidden">
          <p className="text-xs text-ash">Утаснаасаа банкны аппаар шууд төлөх</p>
          <ul className="mt-3 grid grid-cols-4 gap-3">
            {bankLinks.map((bank) => (
              <li key={bank.link}>
                <a href={bank.link} className="flex flex-col items-center gap-1 text-center text-[10px] leading-3">
                  <img src={bank.logo} alt="" className="size-11 rounded-lg" loading="lazy" />
                  {bank.name}
                </a>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}
