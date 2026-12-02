-- Typed-name group answers at check-in. A group created without a member list asks each person
-- to type their own name on the RSVP (0003). Those names now appear for staff too, in the same
-- searchable list as listed members (0005), and each person's own arrival is recorded.
--
-- Staff choose a person by id: a group member's id or a typed-name answer's id. Both are
-- random uuids, so check_in_member looks in group_members first, then group_rsvps.
-- Function signatures are unchanged, so the deployed API keeps working with this migration.

alter table public.group_rsvps add column checked_in_at timestamptz;

-- updated_at is the time of the guest's answer: a check-in must not change it.
drop trigger validate_group_rsvp on public.group_rsvps;
create trigger validate_group_rsvp before insert or update of party_id, name, attendance, guest_count
on public.group_rsvps for each row execute function public.validate_group_rsvp();

-- Everyone staff can choose from in a group: listed members and people who typed their name.
-- (A group that gained a member list later can have both.)
create or replace function public.group_members_for_staff(p_party uuid)
returns jsonb language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(person order by lower(person->>'name'), person->>'id'), '[]'::jsonb) from (
    select jsonb_build_object('id', m.id, 'name', m.name, 'attendance', m.attendance,
      'guestCount', case when m.attendance = 'attending' then 1 else 0 end, 'checkedInAt', m.checked_in_at) as person
    from public.group_members m where m.party_id = p_party
    union all
    select jsonb_build_object('id', g.id, 'name', g.name, 'attendance', g.attendance,
      'guestCount', g.guest_count, 'checkedInAt', g.checked_in_at)
    from public.group_rsvps g where g.party_id = p_party
  ) people;
$$;

-- check_in: every group now returns its list of people (possibly empty).
create or replace function public.check_in(p_token_hash text default null, p_party_id uuid default null)
returns jsonb language plpgsql set search_path = '' as $$
declare
  p public.invitation_parties;
  r public.rsvps;
  already boolean;
begin
  select * into p from public.invitation_parties
  where (p_token_hash is not null and token_hash = p_token_hash) or (p_party_id is not null and id = p_party_id)
  for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  already := p.checked_in_at is not null and not p.is_group;
  if p.checked_in_at is null then
    update public.invitation_parties set checked_in_at = now() where id = p.id returning checked_in_at into p.checked_in_at;
  end if;
  select * into r from public.rsvps where party_id = p.id;
  return jsonb_build_object('id', p.id, 'name', p.display_name, 'maxGuests', p.max_guests,
    'checkedInAt', p.checked_in_at, 'already', already, 'rsvp', public.rsvp_json(r),
    'group', case when p.is_group then public.group_summary(p.id) end,
    'members', case when p.is_group then public.group_members_for_staff(p.id) end);
end;
$$;

-- Staff: record one person's arrival in a group (a listed member or a typed-name answer), by
-- the group QR code or the group id. A second time reports "already".
create or replace function public.check_in_member(p_member_id uuid, p_token_hash text default null, p_party_id uuid default null)
returns jsonb language plpgsql set search_path = '' as $$
declare
  p public.invitation_parties;
  m public.group_members;
  g public.group_rsvps;
  person jsonb;
  arrived timestamptz;
  already boolean;
begin
  select * into p from public.invitation_parties
  where (p_token_hash is not null and token_hash = p_token_hash) or (p_party_id is not null and id = p_party_id);
  if not found then raise exception 'NOT_FOUND'; end if;

  select * into m from public.group_members where id = p_member_id and party_id = p.id for update;
  if found then
    already := m.checked_in_at is not null;
    if not already then
      update public.group_members set checked_in_at = now() where id = m.id returning * into m;
    end if;
    arrived := m.checked_in_at;
    person := jsonb_build_object('id', m.id, 'name', m.name, 'attendance', m.attendance,
      'guestCount', case when m.attendance = 'attending' then 1 else 0 end, 'checkedInAt', m.checked_in_at);
  else
    select * into g from public.group_rsvps where id = p_member_id and party_id = p.id for update;
    if not found then raise exception 'NOT_FOUND'; end if;
    already := g.checked_in_at is not null;
    if not already then
      update public.group_rsvps set checked_in_at = now() where id = g.id returning * into g;
    end if;
    arrived := g.checked_in_at;
    person := jsonb_build_object('id', g.id, 'name', g.name, 'attendance', g.attendance,
      'guestCount', g.guest_count, 'checkedInAt', g.checked_in_at);
  end if;

  if not already then
    update public.invitation_parties set checked_in_at = coalesce(checked_in_at, arrived) where id = p.id;
  end if;
  return jsonb_build_object('id', p.id, 'name', p.display_name, 'maxGuests', p.max_guests,
    'checkedInAt', arrived, 'already', already, 'rsvp', null,
    'group', public.group_summary(p.id),
    'member', person,
    'members', public.group_members_for_staff(p.id));
end;
$$;

-- Staff search also finds typed names; a group is returned with its list of people.
create or replace function public.staff_find_parties(p_query text)
returns jsonb language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(item order by item->>'name'), '[]'::jsonb) from (
    select jsonb_build_object('id', p.id, 'name', p.display_name, 'maxGuests', p.max_guests,
      'checkedInAt', p.checked_in_at, 'rsvp', public.rsvp_json(r),
      'group', case when p.is_group then public.group_summary(p.id) end,
      'members', case when p.is_group then public.group_members_for_staff(p.id) end) as item
    from public.invitation_parties p
    left join public.rsvps r on r.party_id = p.id
    where char_length(btrim(coalesce(p_query, ''))) >= 2
      and (strpos(lower(p.display_name), lower(btrim(p_query))) > 0
        or exists (select 1 from public.group_members m
                   where m.party_id = p.id and strpos(lower(m.name), lower(btrim(p_query))) > 0)
        or exists (select 1 from public.group_rsvps g
                   where g.party_id = p.id and strpos(lower(g.name), lower(btrim(p_query))) > 0))
    order by p.display_name
    limit 10
  ) found;
$$;

-- Owner view: each typed-name answer with its arrival.
create or replace view private.group_responses as
  select p.display_name as "group", g.name, g.attendance, g.guest_count, g.updated_at, g.checked_in_at
  from public.group_rsvps g
  join public.invitation_parties p on p.id = g.party_id
  order by p.display_name, g.created_at;

revoke all on all tables in schema private from public, anon, authenticated;
