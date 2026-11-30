-- M7-A2: sound authoring RPCs (duplicate + multi-row replaces).
begin;
select plan(12);

insert into auth.users (
  id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('bbbbbbbb-bbbb-4ccc-8ddd-150000000001','authenticated','authenticated','m7a2-writer@test.local',crypt('x',gen_salt('bf')),now(),'{}','{}',now(),now()),
  ('bbbbbbbb-bbbb-4ccc-8ddd-150000000002','authenticated','authenticated','m7a2-sound@test.local',crypt('x',gen_salt('bf')),now(),'{}','{}',now(),now());

insert into public.staff (user_id, display_name, role, active) values
  ('bbbbbbbb-bbbb-4ccc-8ddd-150000000001', 'M7A2 Writer', 'writer', true),
  ('bbbbbbbb-bbbb-4ccc-8ddd-150000000002', 'M7A2 Sound', 'sound', true);

-- ---------------------------------------------------------------------------
-- 1–2. Writer refused; sound can duplicate profile with layers+assets
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claim.sub', 'bbbbbbbb-bbbb-4ccc-8ddd-150000000001', true);
select set_config('request.jwt.claim.role', 'authenticated', true);
set local role authenticated;

select throws_ok(
  $$select public.fn_duplicate_ambience_profile(
      'aaaaaaaa-bbbb-4ccc-8ddd-000000000080',
      'm7a2-writer-dup',
      'Writer Dup'
    )$$,
  '42501',
  null,
  'writer cannot duplicate ambience profile'
);

reset role;

select set_config('request.jwt.claim.sub', 'bbbbbbbb-bbbb-4ccc-8ddd-150000000002', true);
select set_config('request.jwt.claim.role', 'authenticated', true);
set local role authenticated;

select lives_ok(
  $$select public.fn_duplicate_ambience_profile(
      'aaaaaaaa-bbbb-4ccc-8ddd-000000000080',
      'm7a2-marsh-copy',
      'Marsh copy'
    )$$,
  'sound can duplicate ambience profile'
);

reset role;

select ok(
  (
    select count(*)::int
      from public.ambience_layers l
      join public.ambience_profiles p on p.id = l.profile_id
     where p.slug = 'm7a2-marsh-copy'
  ) = (
    select count(*)::int
      from public.ambience_layers
     where profile_id = 'aaaaaaaa-bbbb-4ccc-8ddd-000000000080'
  ),
  'duplicated profile has same layer count'
);

select ok(
  exists (
    select 1
      from public.ambience_layer_assets a
      join public.ambience_layers l on l.id = a.layer_id
      join public.ambience_profiles p on p.id = l.profile_id
     where p.slug = 'm7a2-marsh-copy'
  ),
  'duplicated profile copied layer assets'
);

-- ---------------------------------------------------------------------------
-- 3–4. Duplicate layer and music cue (with stems)
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claim.sub', 'bbbbbbbb-bbbb-4ccc-8ddd-150000000002', true);
select set_config('request.jwt.claim.role', 'authenticated', true);
set local role authenticated;

select lives_ok(
  $$select public.fn_duplicate_ambience_layer(
      'aaaaaaaa-bbbb-4ccc-8ddd-000000000083'
    )$$,
  'sound can duplicate ambience layer'
);

select lives_ok(
  $$select public.fn_duplicate_music_cue(
      'aaaaaaaa-bbbb-4ccc-8ddd-000000000091',
      'M7A2 cue copy'
    )$$,
  'sound can duplicate music cue'
);

reset role;

select ok(
  (
    select count(*)::int
      from public.music_cue_stems s
      join public.music_cues c on c.id = s.cue_id
     where c.name = 'M7A2 cue copy'
  ) = 2,
  'duplicated cue copied two stems'
);

-- ---------------------------------------------------------------------------
-- 5. Atomic layer assets: bad payload rolls back
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claim.sub', 'bbbbbbbb-bbbb-4ccc-8ddd-150000000002', true);
select set_config('request.jwt.claim.role', 'authenticated', true);
set local role authenticated;

select throws_ok(
  $$select public.fn_set_layer_assets(
      'aaaaaaaa-bbbb-4ccc-8ddd-000000000083',
      '[{"asset_id":"not-a-uuid","weight":1}]'::jsonb
    )$$,
  '22023',
  'invalid asset row shape',
  'bad layer assets payload refused'
);

reset role;

select ok(
  exists (
    select 1
      from public.ambience_layer_assets
     where layer_id = 'aaaaaaaa-bbbb-4ccc-8ddd-000000000083'
  ),
  'layer assets unchanged after failed replace'
);

-- ---------------------------------------------------------------------------
-- 6. Landcover mapping + create zone
-- ---------------------------------------------------------------------------
select set_config('request.jwt.claim.sub', 'bbbbbbbb-bbbb-4ccc-8ddd-150000000002', true);
select set_config('request.jwt.claim.role', 'authenticated', true);
set local role authenticated;

select lives_ok(
  $$select public.fn_set_landcover_class_profiles(
      '[{"code":11,"profile_id":"aaaaaaaa-bbbb-4ccc-8ddd-000000000081"}]'::jsonb
    )$$,
  'sound can remap landcover class profile'
);

select lives_ok(
  $$select public.fn_admin_create_zone(
      'ambience',
      'aaaaaaaa-bbbb-4ccc-8ddd-000000000001',
      'M7A2 e2e zone',
      '{"type":"Polygon","coordinates":[[[-111.9301,40.9601],[-111.9299,40.9601],[-111.9299,40.9603],[-111.9301,40.9603],[-111.9301,40.9601]]]}',
      'aaaaaaaa-bbbb-4ccc-8ddd-000000000080',
      50,
      40
    )$$,
  'sound can create ambience zone with boundary'
);

reset role;

select ok(
  (
    select profile_id::text
      from public.landcover_classes
     where code = 11
  ) = 'aaaaaaaa-bbbb-4ccc-8ddd-000000000081',
  'landcover class 11 remapped to urban'
);

select * from finish();
rollback;
