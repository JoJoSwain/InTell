-- PRIOR-TELLINGS-TITLES: telling_title CHECK + published label-only allowlist.
begin;
select plan(6);

select set_config('request.jwt.claim.role', 'service_role', true);

-- Seed Beginning's first revision (revision_no = 1) exists.
select ok(
  exists (
    select 1 from public.fragment_revisions
     where fragment_id = 'aaaaaaaa-bbbb-4ccc-8ddd-000000000030'
       and revision_no = 1
  ),
  'seed has original revision 1'
);

-- CHECK rejects empty / overlong
select throws_ok(
  $$update public.fragment_revisions
      set telling_title = ''
    where fragment_id = 'aaaaaaaa-bbbb-4ccc-8ddd-000000000030'
      and revision_no = 1$$,
  '23514',
  null,
  'empty telling_title rejected'
);

select throws_ok(
  $$update public.fragment_revisions
      set telling_title = repeat('x', 61)
    where fragment_id = 'aaaaaaaa-bbbb-4ccc-8ddd-000000000030'
      and revision_no = 1$$,
  '23514',
  null,
  'telling_title over 60 rejected'
);

-- Valid title under service_role
update public.fragment_revisions
   set telling_title = 'First light', updated_at = now()
 where fragment_id = 'aaaaaaaa-bbbb-4ccc-8ddd-000000000030'
   and revision_no = 1;

select is(
  (
    select telling_title from public.fragment_revisions
     where fragment_id = 'aaaaaaaa-bbbb-4ccc-8ddd-000000000030'
       and revision_no = 1
  ),
  'First light',
  'service_role can set telling_title'
);

-- Authenticated label-only update allowed on published row
select set_config('request.jwt.claim.role', 'authenticated', true);
select set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', true);

update public.fragment_revisions
   set telling_title = 'Renamed light', updated_at = now()
 where fragment_id = 'aaaaaaaa-bbbb-4ccc-8ddd-000000000030'
   and revision_no = 1
   and status is distinct from 'draft';

select is(
  (
    select telling_title from public.fragment_revisions
     where fragment_id = 'aaaaaaaa-bbbb-4ccc-8ddd-000000000030'
       and revision_no = 1
  ),
  'Renamed light',
  'authenticated may change telling_title on published revision'
);

-- Authenticated cannot change other columns on published
select throws_ok(
  $$update public.fragment_revisions
      set change_note = 'nope'
    where fragment_id = 'aaaaaaaa-bbbb-4ccc-8ddd-000000000030'
      and revision_no = 1
      and status is distinct from 'draft'$$,
  '42501',
  null,
  'authenticated cannot change change_note on published revision'
);

select * from finish();
rollback;
