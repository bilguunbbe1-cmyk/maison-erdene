-- Maison Erdene · 0006: QPay simulator
--
-- QPay does not publish sandbox credentials, so the project ships its own
-- stand-in: the qpay-sandbox Edge Function answers the same API calls as
-- merchant-sandbox.qpay.mn (token, invoice, payment/check) and calls the shop's
-- callback when someone presses "pay" on its test page. No money moves.
--
-- The shop's own qpay function does not know the difference. Pointing
-- QPAY_BASE_URL back at real QPay switches the simulator off.

-- The simulator's own record of the invoices it issued, the way QPay keeps
-- them on its side. It is not part of the shop's data model.
create table public.qpay_sandbox_invoices (
  invoice_id         uuid primary key default gen_random_uuid(),
  sender_invoice_no  text not null,
  description        text not null default '',
  amount             numeric(12, 2) not null check (amount > 0),
  callback_url       text not null,
  status             text not null default 'OPEN' check (status in ('OPEN', 'PAID')),
  payment_id         uuid unique,
  created_at         timestamptz not null default now(),
  paid_at            timestamptz
);

-- Only the simulator (service_role) reads and writes it. RLS is on with no
-- policies, so the anon and authenticated roles see nothing.
alter table public.qpay_sandbox_invoices enable row level security;
revoke all on public.qpay_sandbox_invoices from anon, authenticated;
