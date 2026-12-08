-- Maison Erdene · 0005: switch payments from Stripe to QPay
--
-- QPay works in tögrög, so prices move from USD to MNT. The customer pays by
-- scanning a QR code (or tapping their bank app's link) instead of leaving the
-- site for a hosted card page.

-- ---------------------------------------------------------------------------
-- Prices: USD -> MNT
-- ---------------------------------------------------------------------------

-- One fixed rate for the whole shop, so every price, order and payment made in
-- the Stripe test period stays consistent with the new ones. Those orders were
-- test data, so converting them does not rewrite any real history.
update public.products    set price = price * 3500;
update public.order_items set unit_price = unit_price * 3500;
update public.orders      set total = total * 3500;
update public.payments    set amount = amount * 3500, currency = 'mnt';

alter table public.payments alter column provider set default 'qpay';
alter table public.payments alter column currency set default 'mnt';

-- ---------------------------------------------------------------------------
-- Orders: the QPay invoice
-- ---------------------------------------------------------------------------

-- invoice_id is what QPay calls the invoice. It stays unique, so one invoice can
-- never be tied to two orders.
alter table public.orders rename column stripe_session_id to invoice_id;

-- What the order page needs to show the invoice again after a refresh. The QR
-- picture is a base64 PNG from QPay, a few KB. Customers only ever read their
-- own rows (RLS), and only the Edge Function writes these columns.
alter table public.orders
  add column qr_text     text,
  add column qr_image    text,
  add column payment_url text,
  add column bank_links  jsonb not null default '[]'::jsonb,
  add column expires_at  timestamptz;

-- ---------------------------------------------------------------------------
-- Pending -> paid, called only by the QPay Edge Functions
-- ---------------------------------------------------------------------------

drop function public.mark_order_paid(text, numeric, text);

-- p_invoice: the QPay invoice the order was created with.
-- p_payment: QPay's payment_id. payments.provider_ref is unique, so the callback
-- and the "check payment" button can both run for the same payment and it is
-- still recorded once.
create function public.mark_order_paid(
  p_invoice text,
  p_payment text,
  p_amount numeric,
  p_currency text
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders;
  v_item record;
begin
  select * into v_order
  from public.orders
  where invoice_id = p_invoice
  for update;

  if not found then
    raise exception 'No order for invoice %', p_invoice;
  end if;

  if v_order.status in ('paid', 'shipped', 'delivered') then
    return 'already_paid';
  end if;

  -- The invoice is created for the exact total, so less than that means
  -- something is wrong. Better to leave the order pending than to ship it.
  if p_amount < v_order.total then
    raise exception 'Invoice % paid % but the order total is %', p_invoice, p_amount, v_order.total;
  end if;

  -- The customer paid after the order expired and the bags went back on sale.
  -- Keep a record so the admin sees it on the payments page and refunds it.
  if v_order.status = 'cancelled' then
    insert into public.payments (order_id, provider, provider_ref, amount, currency, status)
    values (v_order.id, 'qpay', p_payment, p_amount, p_currency, 'needs_refund')
    on conflict (provider_ref) do nothing;
    return 'needs_refund';
  end if;

  update public.orders set status = 'paid', paid_at = now() where id = v_order.id;

  insert into public.payments (order_id, provider, provider_ref, amount, currency, status)
  values (v_order.id, 'qpay', p_payment, p_amount, p_currency, 'succeeded');

  -- One certificate per physical bag, so quantity 2 gets two serial numbers.
  for v_item in
    select id, quantity from public.order_items where order_id = v_order.id
  loop
    insert into public.certificates (order_item_id, serial)
    select v_item.id,
           'ME-' || to_char(now(), 'YYYY') || '-' ||
           upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10))
    from generate_series(1, v_item.quantity);
  end loop;

  return 'paid';
end;
$$;

revoke execute on function public.mark_order_paid(text, text, numeric, text)
  from public, anon, authenticated;
grant execute on function public.mark_order_paid(text, text, numeric, text) to service_role;

-- ---------------------------------------------------------------------------
-- Expiry
-- ---------------------------------------------------------------------------

-- Stripe told us when a checkout expired. QPay does not, so the database checks
-- for itself: unpaid orders past expires_at are cancelled, their stock goes back
-- on sale and the bags go back in the customer's cart.
create function public.expire_pending_orders()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order uuid;
  v_count integer := 0;
begin
  for v_order in
    select id from public.orders
    where status = 'pending'
      and coalesce(expires_at, created_at + interval '30 minutes') < now()
  loop
    if public.cancel_pending_order(v_order, true) then
      v_count := v_count + 1;
    end if;
  end loop;
  return v_count;
end;
$$;

revoke execute on function public.expire_pending_orders() from public, anon, authenticated;
grant execute on function public.expire_pending_orders() to service_role;

-- pg_cron runs the check every 5 minutes inside the database.
create extension if not exists pg_cron with schema pg_catalog;

select cron.schedule(
  'expire-pending-orders',
  '*/5 * * * *',
  $$select public.expire_pending_orders()$$
);
