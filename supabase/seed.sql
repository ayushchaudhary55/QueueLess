-- Replace the placeholder with a dedicated demo staff user's Auth UUID before running.
-- Run only in a sandbox project. Re-running preserves queue state.
begin;
do $$
declare
  staff_id text := 'YOUR_SANDBOX_STAFF_AUTH_UUID';
begin
  if not exists (select 1 from auth.users where id::text = staff_id) then
    raise exception 'Set staff_id to an existing sandbox Supabase Auth user UUID.';
  end if;

  insert into ql_accounts (id, role, name) values (staff_id, 'business', 'Alex Morgan')
  on conflict (id) do nothing;
  if not exists (select 1 from ql_accounts where id = staff_id and role = 'business') then
    raise exception 'Seed owner must have a business profile.';
  end if;

  insert into ql_locations (id, owner_id, name, address, category, is_open) values
    ('seed-harbor', staff_id, 'Harbor Family Clinic', '24 Willow Avenue', 'Clinic', true),
    ('seed-studio', staff_id, 'Studio North', '18 Juniper Street', 'Salon', true),
    ('seed-fixwell', staff_id, 'Fixwell Service Center', '105 Market Lane', 'Service center', true),
    ('seed-cedar', staff_id, 'Cedar Dental', '9 Orchard Road', 'Clinic', false)
  on conflict (id) do nothing;

  insert into ql_services (id, location_id, name, minutes) values
    ('seed-harbor', 'seed-harbor', 'General consultation', 8),
    ('seed-studio', 'seed-studio', 'Haircut & styling', 15),
    ('seed-fixwell', 'seed-fixwell', 'Device intake', 6),
    ('seed-cedar', 'seed-cedar', 'New patient check-in', 12)
  on conflict (id) do nothing;

  insert into ql_queues (id, service_id, code, is_open, next_number) values
    ('seed-harbor', 'seed-harbor', 'HARBOR', true, 1),
    ('seed-studio', 'seed-studio', 'STUDIO', true, 1),
    ('seed-fixwell', 'seed-fixwell', 'FIXWELL', true, 1),
    ('seed-cedar', 'seed-cedar', 'CEDAR', true, 1)
  on conflict (id) do nothing;
end $$;
commit;
