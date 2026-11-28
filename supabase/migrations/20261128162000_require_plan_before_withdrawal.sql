create or replace function public.zentro_request_withdrawal(
  p_user_id text, p_id text, p_amount numeric, p_fee numeric, p_net numeric,
  p_method_id text, p_method_name text, p_account_name text, p_account_number text
) returns numeric
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_balance numeric;
  v_before numeric;
  v_status text;
begin
  if p_amount <= 0 or p_fee < 0 or p_net < 0 or p_net > p_amount then
    raise exception 'Invalid withdrawal amounts';
  end if;

  -- Serialize plan purchases and withdrawals on the customer's user row.
  select status, wallet_balance_etb
    into v_status, v_before
    from public.users
   where id = p_user_id and role = 'customer'
   for update;

  if not found or v_status <> 'Active' then
    raise exception 'Active customer account not found';
  end if;

  -- Either a Daily VIP plan or a Welfare plan purchase satisfies eligibility.
  if not exists (
       select 1 from public.purchased_plans where user_id = p_user_id
     )
     and not exists (
       select 1 from public.welfare_enrollments where user_id = p_user_id
     ) then
    raise exception 'Purchase at least one Daily VIP or Welfare plan before requesting a withdrawal';
  end if;

  if v_before < p_amount then
    raise exception 'Insufficient wallet balance';
  end if;

  update public.users
     set wallet_balance_etb = wallet_balance_etb - p_amount
   where id = p_user_id
   returning wallet_balance_etb into v_balance;

  insert into public.withdrawal_requests(
    id,user_id,amount_etb,fee_etb,net_amount_etb,payment_method_id,
    payment_method_name,customer_account_name,customer_account_number,status
  ) values (
    p_id,p_user_id,p_amount,p_fee,p_net,p_method_id,p_method_name,
    p_account_name,p_account_number,'Pending'
  );

  insert into public.wallet_transactions(
    id,user_id,transaction_type,amount_etb,balance_before_etb,
    balance_after_etb,reference_id,status,details
  ) values (
    'wtx-' || substr(gen_random_uuid()::text,1,16),
    p_user_id,'withdrawal_reserve',-p_amount,v_before,v_balance,p_id,
    'Pending','Withdrawal amount reserved pending Admin review'
  );

  insert into public.audit_logs(id,actor,action,target,details)
  values (
    'aud-' || substr(gen_random_uuid()::text,1,12),
    p_user_id,'Withdrawal requested',p_id,
    'Amount ' || p_amount::text || ' ETB; wallet funds reserved'
  );

  return v_balance;
end;
$$;

revoke execute on function public.zentro_request_withdrawal(text,text,numeric,numeric,numeric,text,text,text,text)
  from public, anon, authenticated;
grant execute on function public.zentro_request_withdrawal(text,text,numeric,numeric,numeric,text,text,text,text)
  to service_role;
