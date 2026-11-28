-- Advanced Admin Operations: plan catalogue, transaction review, wallet adjustments and custom Welfare duration.
create table if not exists public.admin_plan_catalog (
  id text primary key,
  plan_type text not null check (plan_type in ('vip','welfare')),
  name text not null,
  tier text,
  level integer,
  label text,
  investment_etb numeric(14,2) not null check (investment_etb > 0),
  daily_income_etb numeric(14,2) not null check (daily_income_etb >= 0),
  duration_days integer not null check (duration_days > 0),
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
insert into public.admin_plan_catalog
(id,plan_type,name,tier,level,label,investment_etb,daily_income_etb,duration_days,is_active,sort_order)
values
('vip-1','vip','VIP 1','VIP 1',1,'Starter',700,130,30,true,1),
('vip-2','vip','VIP 2','VIP 2',2,'Standard',1500,300,30,true,2),
('vip-3','vip','VIP 3','VIP 3',3,'Growth',3000,600,30,true,3),
('vip-4','vip','VIP 4','VIP 4',4,'Executive',5000,900,30,true,4),
('vip-5','vip','VIP 5','VIP 5',5,'Premier',15000,2000,30,true,5),
('vip-6','vip','VIP 6','VIP 6',6,'Apex',25000,5000,30,true,6),
('welfare-1','welfare','Plan 1',null,null,null,3000,1000,5,true,1),
('welfare-2','welfare','Plan 2',null,null,null,5000,1500,5,true,2),
('welfare-3','welfare','Plan 3',null,null,null,10000,3000,5,true,3),
('welfare-4','welfare','Plan 4',null,null,null,15000,4000,7,true,4),
('welfare-5','welfare','Plan 5',null,null,null,25000,7000,7,true,5)
on conflict (id) do nothing;
alter table public.admin_plan_catalog enable row level security;
alter table public.admin_plan_catalog force row level security;
revoke all on public.admin_plan_catalog from public, anon, authenticated;
grant all on public.admin_plan_catalog to service_role;
drop policy if exists admin_plan_catalog_service_role_only on public.admin_plan_catalog;
create policy admin_plan_catalog_service_role_only on public.admin_plan_catalog
  for all to service_role using ((select auth.role())='service_role') with check ((select auth.role())='service_role');

create table if not exists public.admin_transaction_flags (
  id text primary key,
  transaction_type text not null check (transaction_type in ('deposit','withdrawal','wallet')),
  transaction_id text not null,
  user_id text not null references public.users(id) on delete restrict,
  severity text not null check (severity in ('low','medium','high','critical')),
  note text not null,
  status text not null default 'Open' check (status in ('Open','Under Review','Resolved')),
  created_by text not null,
  created_at timestamptz not null default now(),
  resolved_by text,
  resolved_at timestamptz,
  unique(transaction_type,transaction_id)
);
alter table public.admin_transaction_flags enable row level security;
alter table public.admin_transaction_flags force row level security;
revoke all on public.admin_transaction_flags from public, anon, authenticated;
grant all on public.admin_transaction_flags to service_role;
drop policy if exists admin_transaction_flags_service_role_only on public.admin_transaction_flags;
create policy admin_transaction_flags_service_role_only on public.admin_transaction_flags
  for all to service_role using ((select auth.role())='service_role') with check ((select auth.role())='service_role');

create table if not exists public.admin_wallet_adjustments (
  id text primary key,
  user_id text not null references public.users(id) on delete restrict,
  amount_etb numeric(14,2) not null check (amount_etb <> 0),
  reason text not null,
  created_by text not null,
  balance_before_etb numeric(14,2) not null,
  balance_after_etb numeric(14,2) not null,
  created_at timestamptz not null default now()
);
alter table public.admin_wallet_adjustments enable row level security;
alter table public.admin_wallet_adjustments force row level security;
revoke all on public.admin_wallet_adjustments from public, anon, authenticated;
grant all on public.admin_wallet_adjustments to service_role;
drop policy if exists admin_wallet_adjustments_service_role_only on public.admin_wallet_adjustments;
create policy admin_wallet_adjustments_service_role_only on public.admin_wallet_adjustments
  for all to service_role using ((select auth.role())='service_role') with check ((select auth.role())='service_role');

alter table public.wallet_transactions
  drop constraint if exists wallet_transactions_transaction_type_check;
alter table public.wallet_transactions
  add constraint wallet_transactions_transaction_type_check
  check (transaction_type in (
    'deposit_credit','withdrawal_reserve','withdrawal_refund',
    'vip_plan_purchase','vip_daily_claim','welfare_plan_purchase','welfare_daily_claim',
    'welfare_release','checkin_reward','registration_bonus','commission_credit','gift_code_credit',
    'admin_adjustment_credit','admin_adjustment_debit'
  ));

create index if not exists admin_plan_catalog_active_idx on public.admin_plan_catalog(plan_type,is_active,sort_order);
create index if not exists admin_transaction_flags_status_created_idx on public.admin_transaction_flags(status,created_at desc);
create index if not exists admin_transaction_flags_user_idx on public.admin_transaction_flags(user_id);
create index if not exists admin_wallet_adjustments_user_created_idx on public.admin_wallet_adjustments(user_id,created_at desc);
create index if not exists wallet_transactions_created_idx on public.wallet_transactions(created_at desc);
create index if not exists auth_sessions_role_created_idx on public.auth_sessions(role,created_at desc);
create index if not exists deposit_requests_created_status_idx on public.deposit_requests(created_at desc,status);
create index if not exists withdrawal_requests_created_status_idx on public.withdrawal_requests(created_at desc,status);
create index if not exists users_created_at_idx on public.users(created_at desc);

create or replace function public.zentro_admin_adjust_wallet(
  p_request_id text,
  p_user_id text,
  p_amount numeric,
  p_reason text,
  p_admin text
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user public.users%rowtype;
  v_after numeric(14,2);
  v_existing public.admin_wallet_adjustments%rowtype;
  v_type text;
begin
  if p_request_id is null or length(btrim(p_request_id)) < 8 or length(p_request_id) > 100 then
    raise exception 'A valid unique adjustment request id is required';
  end if;
  if p_amount is null or p_amount = 0 or abs(p_amount) > 1000000 or
     abs(p_amount * 100 - round(p_amount * 100)) > 0.000001 then
    raise exception 'Adjustment must be non-zero, at most 1,000,000 ETB, with 2 decimal places';
  end if;
  if p_reason is null or length(btrim(p_reason)) < 5 or length(btrim(p_reason)) > 500 then
    raise exception 'A reason between 5 and 500 characters is required';
  end if;
  select * into v_existing from public.admin_wallet_adjustments where id = p_request_id;
  if found then
    return jsonb_build_object('ok',true,'duplicate',true,'balanceBeforeEtb',v_existing.balance_before_etb,'balanceAfterEtb',v_existing.balance_after_etb);
  end if;
  select * into v_user from public.users where id = p_user_id and role = 'customer' and status = 'Active' for update;
  if not found then raise exception 'Active customer account not found'; end if;
  if v_user.wallet_balance_etb + p_amount < 0 then raise exception 'Wallet balance cannot become negative'; end if;
  v_after := v_user.wallet_balance_etb + p_amount;
  update public.users set wallet_balance_etb = v_after where id = p_user_id;
  insert into public.admin_wallet_adjustments(id,user_id,amount_etb,reason,created_by,balance_before_etb,balance_after_etb)
  values(p_request_id,p_user_id,p_amount,btrim(p_reason),p_admin,v_user.wallet_balance_etb,v_after);
  v_type := case when p_amount > 0 then 'admin_adjustment_credit' else 'admin_adjustment_debit' end;
  insert into public.wallet_transactions(id,user_id,transaction_type,amount_etb,balance_before_etb,balance_after_etb,reference_id,status,details)
  values('wtx-' || substr(gen_random_uuid()::text,1,16),p_user_id,v_type,p_amount,v_user.wallet_balance_etb,v_after,p_request_id,'Completed',btrim(p_reason));
  insert into public.audit_logs(id,actor,action,target,details)
  values('aud-' || substr(gen_random_uuid()::text,1,12),p_admin,
    case when p_amount > 0 then 'Wallet credit adjustment' else 'Wallet debit adjustment' end,
    p_user_id,'Request ' || p_request_id || '; amount ' || p_amount::text || ' ETB; reason: ' || btrim(p_reason));
  return jsonb_build_object('ok',true,'duplicate',false,'balanceBeforeEtb',v_user.wallet_balance_etb,'balanceAfterEtb',v_after);
end;
$$;
revoke all on function public.zentro_admin_adjust_wallet(text,text,numeric,text,text) from public, anon, authenticated;
grant execute on function public.zentro_admin_adjust_wallet(text,text,numeric,text,text) to service_role;

create or replace function public.zentro_buy_welfare_plan(
  p_user_id text,
  p_id text,
  p_plan_id text,
  p_plan_name text,
  p_investment numeric,
  p_daily_amount numeric,
  p_duration_days integer
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_status text;
  v_before numeric(14,2);
  v_after numeric(14,2);
  v_now timestamptz := clock_timestamp();
  v_now_ms bigint;
  v_matures_ms bigint;
begin
  if p_investment <= 0 or p_daily_amount <= 0 or p_duration_days < 1 or p_duration_days > 365 then
    raise exception 'Invalid Welfare plan parameters';
  end if;
  select status,wallet_balance_etb into v_status,v_before
    from public.users where id=p_user_id and role='customer' for update;
  if not found or v_status <> 'Active' then raise exception 'Active customer account not found'; end if;
  if v_before < p_investment then return jsonb_build_object('ok',false,'error','Insufficient wallet balance'); end if;
  v_after := v_before - p_investment;
  v_now_ms := floor(extract(epoch from v_now) * 1000)::bigint;
  v_matures_ms := v_now_ms + (p_duration_days::bigint * 86400000);
  update public.users set wallet_balance_etb=v_after where id=p_user_id;
  insert into public.welfare_enrollments(id,user_id,plan_id,plan_name,investment_etb,daily_amount_etb,duration_days,claimed_days,accumulated_etb,started_at,started_at_ms,matures_at_ms,last_claim_at_ms,status)
  values(p_id,p_user_id,p_plan_id,p_plan_name,p_investment,p_daily_amount,p_duration_days,0,0,v_now,v_now_ms,v_matures_ms,v_now_ms,'Active');
  insert into public.wallet_transactions(id,user_id,transaction_type,amount_etb,balance_before_etb,balance_after_etb,reference_id,status,details)
  values('wtx-' || substr(gen_random_uuid()::text,1,16),p_user_id,'welfare_plan_purchase',-p_investment,v_before,v_after,p_id,'Completed','Welfare plan purchase');
  insert into public.activities(id,user_id,action,plan_tier,status,created_at)
  values('act-' || substr(gen_random_uuid()::text,1,12),p_user_id,'Welfare Plan Purchased',p_plan_name,'Completed',v_now);
  insert into public.notifications(id,user_id,title,message,type,is_read,created_at)
  values('ntf-' || substr(gen_random_uuid()::text,1,12),p_user_id,'Welfare plan activated',
    'Your first daily Welfare claim becomes available 24 hours after activation. Your vault matures after ' || p_duration_days::text || ' days.','success',false,v_now);
  insert into public.audit_logs(id,actor,action,target,details,created_at)
  values('aud-' || substr(gen_random_uuid()::text,1,12),p_user_id,'Welfare plan purchased',p_id,
    'Plan ' || p_plan_id || '; investment ' || p_investment::text || ' ETB',v_now);
  return jsonb_build_object('ok',true,'id',p_id,'walletBalanceEtb',v_after,'startedAtMs',v_now_ms,'maturesAtMs',v_matures_ms);
end;
$$;
revoke all on function public.zentro_buy_welfare_plan(text,text,text,text,numeric,numeric,integer) from public, anon, authenticated;
grant execute on function public.zentro_buy_welfare_plan(text,text,text,text,numeric,numeric,integer) to service_role;


-- Apply an Admin plan edit atomically to the catalogue and every existing VIP/Welfare purchase.
create or replace function public.zentro_admin_update_plan(
  p_plan_id text,
  p_name text,
  p_investment numeric,
  p_daily_income numeric,
  p_duration_days integer,
  p_is_active boolean,
  p_admin text
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_plan public.admin_plan_catalog%rowtype;
  v_changed integer := 0;
  v_now timestamptz := clock_timestamp();
begin
  if p_name is null or length(btrim(p_name)) < 1 or length(btrim(p_name)) > 80 then
    raise exception 'Plan name must be between 1 and 80 characters';
  end if;
  if p_investment is null or p_investment <= 0 or p_investment > 100000000 or
     p_daily_income is null or p_daily_income <= 0 or p_daily_income > 100000000 or
     p_duration_days is null or p_duration_days < 1 or p_duration_days > 365 then
    raise exception 'Invalid plan price, daily income or duration';
  end if;
  select * into v_plan from public.admin_plan_catalog where id = p_plan_id for update;
  if not found then raise exception 'Plan not found'; end if;

  update public.admin_plan_catalog
     set name = btrim(p_name),
         tier = case when v_plan.plan_type = 'vip' then btrim(p_name) else tier end,
         label = case when v_plan.plan_type = 'vip' then btrim(p_name) else label end,
         investment_etb = p_investment,
         daily_income_etb = p_daily_income,
         duration_days = p_duration_days,
         is_active = p_is_active,
         updated_at = v_now
   where id = p_plan_id;

  if v_plan.plan_type = 'vip' then
    update public.purchased_plans
       set tier = btrim(p_name),
           investment_etb = p_investment,
           daily_income_etb = p_daily_income,
           cycle_days = greatest(p_duration_days, claimed_days),
           expires_at = purchased_at + make_interval(days => greatest(p_duration_days, claimed_days)),
           status = case
             when claimed_days >= greatest(p_duration_days, claimed_days) or
                  purchased_at + make_interval(days => greatest(p_duration_days, claimed_days)) <= v_now
             then 'Expired' else 'Active' end
     where plan_id = p_plan_id;
    get diagnostics v_changed = row_count;
  else
    update public.welfare_enrollments
       set plan_name = btrim(p_name),
           investment_etb = p_investment,
           daily_amount_etb = p_daily_income,
           duration_days = greatest(p_duration_days, claimed_days),
           matures_at_ms = started_at_ms + (greatest(p_duration_days, claimed_days)::bigint * 86400000)
     where plan_id = p_plan_id;
    get diagnostics v_changed = row_count;
  end if;

  insert into public.audit_logs(id, actor, action, target, details, created_at)
  values (
    'aud-' || substr(gen_random_uuid()::text,1,12), p_admin,
    'Plan updated for all customers', p_plan_id,
    'Price=' || p_investment::text || '; daily=' || p_daily_income::text ||
    '; duration=' || p_duration_days::text || '; existing purchases updated=' || v_changed::text ||
    '. Previously credited wallet transactions were not reversed or re-credited.',
    v_now
  );
  return jsonb_build_object('ok',true,'changedExisting',v_changed,'planType',v_plan.plan_type);
end;
$$;
revoke all on function public.zentro_admin_update_plan(text,text,numeric,numeric,integer,boolean,text) from public, anon, authenticated;
grant execute on function public.zentro_admin_update_plan(text,text,numeric,numeric,integer,boolean,text) to service_role;
