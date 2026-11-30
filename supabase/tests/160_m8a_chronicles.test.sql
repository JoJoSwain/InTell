-- M8-A checkpoint: character_highlights, RPCs, snapshot projection (no card_line).
begin;
select plan(12);

insert into auth.users (
  id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('bbbbbbbb-bbbb-4ccc-8ddd-160000000001','authenticated','authenticated','m8a-writer@test.local',crypt('x',gen_salt('bf')),now(),'{}','{}',now(),now()),
  ('bbbbbbbb-bbbb-4ccc-8ddd-160000000002','authenticated','authenticated','m8a-viewer@test.local',crypt('x',gen_salt('bf')),now(),'{}','{}',now(),now());

insert into public.staff (user_id, display_name, role, active) values
  ('bbbbbbbb-bbbb-4ccc-8ddd-160000000001', 'M8A Writer', 'writer', true),
  ('bbbbbbbb-bbbb-4ccc-8ddd-160000000002', 'M8A Viewer', 'viewer', true);

-- Schema
select has_column('public', 'characters', 'has_card', 'characters.has_card exists');
select has_column('public', 'characters', 'leitmotif_asset_id', 'characters.leitmotif_asset_id exists');
select has_column('public', 'characters', 'leitmotif_description', 'characters.leitmotif_description exists');
select has_table('public', 'character_highlights', 'character_highlights exists');
select hasnt_column('public', 'fragment_characters', 'card_line', 'card_line dropped');

-- service_role can use the table; writer can write; viewer cannot insert
select set_config('request.jwt.claim.sub', 'bbbbbbbb-bbbb-4ccc-8ddd-160000000002', true);
select set_config('request.jwt.claim.role', 'authenticated', true);
set local role authenticated;

select throws_ok(
  $$insert into public.character_highlights (character_id, slot, fragment_id, title)
    values (
      'aaaaaaaa-bbbb-4ccc-8ddd-000000000020',
      1,
      'aaaaaaaa-bbbb-4ccc-8ddd-000000000030',
      '{"en":"viewer"}'::jsonb
    )$$,
  '42501',
  null,
  'viewer cannot insert character_highlights'
);

reset role;

select set_config('request.jwt.claim.sub', 'bbbbbbbb-bbbb-4ccc-8ddd-160000000001', true);
select set_config('request.jwt.claim.role', 'authenticated', true);
set local role authenticated;

select lives_ok(
  $$select public.fn_set_character_highlights(
      'aaaaaaaa-bbbb-4ccc-8ddd-000000000020',
      '[{
        "slot":1,
        "fragment_id":"aaaaaaaa-bbbb-4ccc-8ddd-000000000030",
        "title":{"en":"Meeting"}
      }]'::jsonb
    )$$,
  'writer can set character highlights'
);

select throws_ok(
  $$select public.fn_set_character_highlights(
      'aaaaaaaa-bbbb-4ccc-8ddd-000000000020',
      '[{
        "slot":1,
        "fragment_id":"00000000-0000-4000-8000-000000000099",
        "title":{"en":"bad"}
      }]'::jsonb
    )$$,
  'P0002',
  'fragment not found',
  'unknown fragment rolls back highlight replace'
);

reset role;

select ok(
  exists (
    select 1
      from public.character_highlights
     where character_id = 'aaaaaaaa-bbbb-4ccc-8ddd-000000000020'
       and slot = 1
       and fragment_id = 'aaaaaaaa-bbbb-4ccc-8ddd-000000000030'
  ),
  'prior highlight remains after failed replace'
);

-- Snapshot projection (service_role)
select set_config('request.jwt.claim.role', 'service_role', true);
set local role postgres;

select ok(
  (public.fn_snapshot_projection('character', 'aaaaaaaa-bbbb-4ccc-8ddd-000000000020')
    ? 'hasCard')
  and (public.fn_snapshot_projection('character', 'aaaaaaaa-bbbb-4ccc-8ddd-000000000020')
    -> 'highlights' -> 0 ->> 'fragmentId')
    = 'aaaaaaaa-bbbb-4ccc-8ddd-000000000030',
  'character snapshot includes hasCard and highlights'
);

select ok(
  not (
    public.fn_snapshot_projection('fragment', 'aaaaaaaa-bbbb-4ccc-8ddd-000000000030')
      -> 'characters' -> 0 ? 'cardLine'
  ),
  'fragment snapshot character links omit cardLine'
);

select ok(
  has_function_privilege(
    'authenticated',
    'public.fn_set_character_highlights(uuid, jsonb)',
    'EXECUTE'
  ),
  'authenticated can execute fn_set_character_highlights'
);

select * from finish();
rollback;
