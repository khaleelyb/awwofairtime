create table if not exists public.airtime_orders (
  reference text primary key,
  network text not null check (network in ('mtn', 'airtel', 'glo', 'etisalat')),
  phone text not null check (phone ~ '^0[789][0-9]{9}$'),
  amount_ngn integer not null check (amount_ngn between 50 and 50000),
  email text not null,
  status text not null check (
    status in ('pending_payment', 'initialization_failed', 'vend_claimed', 'fulfilled', 'vend_failed')
  ),
  vtpass_request_id text unique,
  created_at timestamptz not null default now()
);

create index if not exists airtime_orders_created_at_idx
  on public.airtime_orders (created_at desc);

alter table public.airtime_orders enable row level security;

create or replace function public.claim_airtime_vend(p_reference text, p_request_id text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  claimed boolean;
begin
  update public.airtime_orders
  set status = 'vend_claimed', vtpass_request_id = p_request_id
  where reference = p_reference and status = 'pending_payment'
  returning true into claimed;

  return coalesce(claimed, false);
end;
$$;

revoke all on function public.claim_airtime_vend(text, text) from public, anon, authenticated;
grant execute on function public.claim_airtime_vend(text, text) to service_role;
