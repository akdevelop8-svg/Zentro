create policy deny_direct_client_access
  on public.admin_control_settings as restrictive
  for all to anon, authenticated
  using (false) with check (false);

create policy deny_direct_client_access
  on public.admin_staff as restrictive
  for all to anon, authenticated
  using (false) with check (false);
