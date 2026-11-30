-- F2: fn_publish_commit is service_role only (authenticated calls via edge/service).
revoke all on function public.fn_publish_commit(uuid) from public, anon, authenticated;
grant execute on function public.fn_publish_commit(uuid) to service_role;
