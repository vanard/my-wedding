-- Number of published wishes, for the "N messages." line and the "page / pages" counter under
-- the list. A number only: no names, messages or party details. Server only, like public_wishes.
create function public.public_wishes_count()
returns integer language sql stable set search_path = '' as $$
  select count(*)::integer from public.wishes w where w.approved;
$$;

revoke all on function public.public_wishes_count() from public, anon, authenticated;
grant execute on function public.public_wishes_count() to service_role;
