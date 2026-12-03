-- ADR 0015: is_primary partial unique + NO_PRIMARY / NO_FRAGMENT_CHARACTERS /
-- HISTORY_REVISION_DROPPED both ways.
begin;
select plan(8);

select set_config('request.jwt.claim.role', 'service_role', true);

-- Clean seed fragment Beginning characters for this test.
delete from public.fragment_characters
 where fragment_id = 'aaaaaaaa-bbbb-4ccc-8ddd-000000000030';

-- NO_FRAGMENT_CHARACTERS when no links
select ok(
  exists (
    select 1
    from jsonb_array_elements(
      public.fn_check_fragment_local(
        (select f from public.fragments f
          where id = 'aaaaaaaa-bbbb-4ccc-8ddd-000000000030')
      )
    ) x
    where x->>'code' = 'NO_FRAGMENT_CHARACTERS'
      and x->>'severity' = 'warning'
  ),
  'NO_FRAGMENT_CHARACTERS warns when fragment has no characters'
);

insert into public.characters (
  id, name, status, has_card, public_intro, home_grove_id, portrait_image_id
) values
  ('bbbbbbbb-bbbb-4ccc-8ddd-174000000001', 'Hist A', 'draft', true,
   '{"en":"A"}'::jsonb, 'aaaaaaaa-bbbb-4ccc-8ddd-000000000010',
   (select id from public.image_assets limit 1)),
  ('bbbbbbbb-bbbb-4ccc-8ddd-174000000002', 'Hist B', 'draft', true,
   '{"en":"B"}'::jsonb, 'aaaaaaaa-bbbb-4ccc-8ddd-000000000010',
   (select id from public.image_assets limit 1));

insert into public.fragment_characters (
  fragment_id, character_id, introduces, prominence, is_primary
) values
  ('aaaaaaaa-bbbb-4ccc-8ddd-000000000030',
   'bbbbbbbb-bbbb-4ccc-8ddd-174000000001', true, 'major', false),
  ('aaaaaaaa-bbbb-4ccc-8ddd-000000000030',
   'bbbbbbbb-bbbb-4ccc-8ddd-174000000002', false, 'minor', false);

select ok(
  exists (
    select 1
    from jsonb_array_elements(
      public.fn_check_fragment_local(
        (select f from public.fragments f
          where id = 'aaaaaaaa-bbbb-4ccc-8ddd-000000000030')
      )
    ) x
    where x->>'code' = 'NO_PRIMARY_CHARACTER'
      and x->>'severity' = 'warning'
  ),
  'NO_PRIMARY_CHARACTER warns when links exist but none primary'
);

select ok(
  not exists (
    select 1
    from jsonb_array_elements(
      public.fn_check_fragment_local(
        (select f from public.fragments f
          where id = 'aaaaaaaa-bbbb-4ccc-8ddd-000000000030')
      )
    ) x
    where x->>'code' = 'NO_FRAGMENT_CHARACTERS'
  ),
  'NO_FRAGMENT_CHARACTERS silent when characters exist'
);

update public.fragment_characters
   set is_primary = true
 where fragment_id = 'aaaaaaaa-bbbb-4ccc-8ddd-000000000030'
   and character_id = 'bbbbbbbb-bbbb-4ccc-8ddd-174000000001';

select ok(
  not exists (
    select 1
    from jsonb_array_elements(
      public.fn_check_fragment_local(
        (select f from public.fragments f
          where id = 'aaaaaaaa-bbbb-4ccc-8ddd-000000000030')
      )
    ) x
    where x->>'code' = 'NO_PRIMARY_CHARACTER'
  ),
  'NO_PRIMARY_CHARACTER silent when a primary is set'
);

-- Partial unique: second primary fails
select throws_ok(
  $$
    update public.fragment_characters
       set is_primary = true
     where fragment_id = 'aaaaaaaa-bbbb-4ccc-8ddd-000000000030'
       and character_id = 'bbbbbbbb-bbbb-4ccc-8ddd-174000000002'
  $$,
  '23505',
  null,
  'partial unique index rejects a second primary'
);

-- HISTORY_REVISION_DROPPED both ways
select ok(
  exists (
    select 1
    from jsonb_array_elements(
      public.fn_check_history_revision_dropped(
        'aaaaaaaa-bbbb-4ccc-8ddd-000000000030',
        array[1, 3],
        array[1]
      )
    ) x
    where x->>'code' = 'HISTORY_REVISION_DROPPED'
      and x->>'severity' = 'warning'
      and (x->>'contingency_revision_no')::int = 3
  ),
  'HISTORY_REVISION_DROPPED warns for missing previous epoch'
);

select ok(
  not exists (
    select 1
    from jsonb_array_elements(
      public.fn_check_history_revision_dropped(
        'aaaaaaaa-bbbb-4ccc-8ddd-000000000030',
        array[1, 3],
        array[1, 3]
      )
    ) x
    where x->>'code' = 'HISTORY_REVISION_DROPPED'
  ),
  'HISTORY_REVISION_DROPPED silent when all previous epochs remain'
);

select ok(
  not exists (
    select 1
    from jsonb_array_elements(
      public.fn_check_history_revision_dropped(
        'aaaaaaaa-bbbb-4ccc-8ddd-000000000030',
        null,
        array[1]
      )
    ) x
    where x->>'code' = 'HISTORY_REVISION_DROPPED'
  ),
  'HISTORY_REVISION_DROPPED silent with no previous pack epochs'
);

select * from finish();
rollback;
