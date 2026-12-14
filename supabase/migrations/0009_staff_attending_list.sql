-- Staff guest list: everyone who answered "hadir", with their arrival, for the check-in
-- page's "Daftar tamu hadir". One row per personal invitation, per listed group member and per
-- typed-name group answer. Names, head counts and arrival times only: no codes, no contact
-- details. Server only (the staff endpoint), like the other check-in functions.
create function public.staff_attending_guests()
returns jsonb language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(person order by lower(person->>'name'), person->>'group', person->>'memberId'), '[]'::jsonb) from (
    select jsonb_build_object('partyId', p.id, 'memberId', null, 'name', p.display_name, 'group', null,
      'guestCount', r.guest_count, 'checkedInAt', p.checked_in_at) as person
    from public.invitation_parties p
    join public.rsvps r on r.party_id = p.id
    where not p.is_group and r.attendance = 'attending'
    union all
    select jsonb_build_object('partyId', p.id, 'memberId', m.id, 'name', m.name, 'group', p.display_name,
      'guestCount', 1, 'checkedInAt', m.checked_in_at)
    from public.group_members m
    join public.invitation_parties p on p.id = m.party_id
    where m.attendance = 'attending'
    union all
    select jsonb_build_object('partyId', p.id, 'memberId', g.id, 'name', g.name, 'group', p.display_name,
      'guestCount', g.guest_count, 'checkedInAt', g.checked_in_at)
    from public.group_rsvps g
    join public.invitation_parties p on p.id = g.party_id
    where g.attendance = 'attending'
  ) people;
$$;

revoke all on function public.staff_attending_guests() from public, anon, authenticated;
grant execute on function public.staff_attending_guests() to service_role;
