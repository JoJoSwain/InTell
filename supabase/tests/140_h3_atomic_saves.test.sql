-- H3 / ADM-1: atomic fn_set_prereq_groups / fn_set_fragment_characters.
begin;
select plan(9);

insert into auth.users (
  id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('bbbbbbbb-bbbb-4ccc-8ddd-140000000001','authenticated','authenticated','h3-writer@test.local',crypt('x',gen_salt('bf')),now(),'{}','{}',now(),now()),
  ('bbbbbbbb-bbbb-4ccc-8ddd-140000000002','authenticated','authenticated','h3-editor@test.local',crypt('x',gen_salt('bf')),now(),'{}','{}',now(),now());

insert into public.staff (user_id, display_name, role, active) values
  ('bbbbbbbb-bbbb-4ccc-8ddd-140000000001', 'H3 Writer', 'writer', true),
  ('bbbbbbbb-bbbb-4ccc-8ddd-140000000002', 'H3 Editor', 'editor', true);

-- Disposable fragment so seed prereq graphs stay intact for other tests in the suite.
insert into public.fragments (
  id, grove_id, tier, title, location, visibility,
  trigger_radius_m, story_order, status
) values (
  'aaaaaaaa-bbbb-4ccc-8ddd-ffff00000140',
  'aaaaaaaa-bbbb-4ccc-8ddd-000000000010',
  'leaf',
  '{"en":"h3 atomic lab"}'::jsonb,
  extensions.ST_SetSRID(extensions.ST_MakePoint(-111.92895673, 40.9612169), 4326)::extensions.geography,
  'standard', 10.67, 940, 'draft'
);

insert into public.fragment_prereq_groups (id, fragment_id, sort_order)
values ('aaaaaaaa-bbbb-4ccc-8ddd-ffff00000141', 'aaaaaaaa-bbbb-4ccc-8ddd-ffff00000140', 0);

insert into public.fragment_prereq_members (group_id, requires_fragment_id, sort_order)
values (
  'aaaaaaaa-bbbb-4ccc-8ddd-ffff00000141',
  'aaaaaaaa-bbbb-4ccc-8ddd-000000000030',
  0
);

-- ---------------------------------------------------------------------------
-- 1. Atomicity: bad member uuid rolls back; prior groups unchanged (editor).
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claim.sub', 'bbbbbbbb-bbbb-4ccc-8ddd-140000000002', true);
select set_config('request.jwt.claim.role', 'authenticated', true);
set local role authenticated;

select throws_ok(
  $$select public.fn_set_prereq_groups(
      'aaaaaaaa-bbbb-4ccc-8ddd-ffff00000140',
      '[{"members":["00000000-0000-4000-8000-000000000099"]}]'::jsonb
    )$$,
  'P0001',
  'required fragment not found',
  'unknown member fragment rolls back the replace'
);

reset role;

select ok(
  exists (
    select 1
      from public.fragment_prereq_groups g
      join public.fragment_prereq_members m on m.group_id = g.id
     where g.id = 'aaaaaaaa-bbbb-4ccc-8ddd-ffff00000141'
       and m.requires_fragment_id = 'aaaaaaaa-bbbb-4ccc-8ddd-000000000030'
  ),
  'prior prereq group and member remain after failed replace'
);

-- ---------------------------------------------------------------------------
-- 2. Writer empty payload with existing groups → 42501; groups unchanged.
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claim.sub', 'bbbbbbbb-bbbb-4ccc-8ddd-140000000001', true);
select set_config('request.jwt.claim.role', 'authenticated', true);
set local role authenticated;

select throws_ok(
  $$select public.fn_set_prereq_groups(
      'aaaaaaaa-bbbb-4ccc-8ddd-ffff00000140',
      '[]'::jsonb
    )$$,
  '42501',
  'prerequisites not writable',
  'writer empty payload refused when groups exist'
);

reset role;

select ok(
  exists (
    select 1
      from public.fragment_prereq_groups
     where id = 'aaaaaaaa-bbbb-4ccc-8ddd-ffff00000141'
  ),
  'groups unchanged after writer empty-payload refusal'
);

-- ---------------------------------------------------------------------------
-- 3. Writer can set characters; writer refused non-empty prerequisites.
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claim.sub', 'bbbbbbbb-bbbb-4ccc-8ddd-140000000001', true);
select set_config('request.jwt.claim.role', 'authenticated', true);
set local role authenticated;

select lives_ok(
  $$select public.fn_set_fragment_characters(
      'aaaaaaaa-bbbb-4ccc-8ddd-ffff00000140',
      '[{
        "character_id":"aaaaaaaa-bbbb-4ccc-8ddd-000000000020",
        "prominence":"minor",
        "introduces":false,
        "card_line":{"en":"h3 writer card"}
      }]'::jsonb
    )$$,
  'writer can set fragment characters'
);

select throws_ok(
  $$select public.fn_set_prereq_groups(
      'aaaaaaaa-bbbb-4ccc-8ddd-ffff00000140',
      '[{"members":["aaaaaaaa-bbbb-4ccc-8ddd-000000000031"]}]'::jsonb
    )$$,
  '42501',
  'prerequisites not writable',
  'writer refused non-empty prerequisite replace by RLS sentinel'
);

reset role;

select ok(
  exists (
    select 1
      from public.fragment_characters
     where fragment_id = 'aaaaaaaa-bbbb-4ccc-8ddd-ffff00000140'
       and character_id = 'aaaaaaaa-bbbb-4ccc-8ddd-000000000020'
       and prominence = 'minor'
  ),
  'writer character link persisted'
);

-- ---------------------------------------------------------------------------
-- 4. Anon cannot execute either function.
-- ---------------------------------------------------------------------------
select ok(
  not has_function_privilege(
    'anon',
    'public.fn_set_prereq_groups(uuid, jsonb)',
    'EXECUTE'
  ),
  'anon cannot execute fn_set_prereq_groups'
);

select ok(
  not has_function_privilege(
    'anon',
    'public.fn_set_fragment_characters(uuid, jsonb)',
    'EXECUTE'
  ),
  'anon cannot execute fn_set_fragment_characters'
);

select * from finish();
rollback;
