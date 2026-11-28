-- PX: null region bounds must not break get_pack_index; omit when no bbox possible.
begin;
select plan(6);

select ok(
  (
    select is_nullable = 'NO'
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'regions'
      and column_name = 'bounds'
  ),
  'regions.bounds is NOT NULL'
);

select ok(
  (
    select jsonb_typeof(public.bounds_geojson(r)) = 'object'
       and public.bounds_geojson(r)->>'type' = 'Polygon'
    from public.regions r
    where r.id = 'aaaaaaaa-bbbb-4ccc-8ddd-000000000001'
  ),
  'bounds_geojson returns a Polygon for the seed region'
);

-- Editor JWT so fn_admin_upsert_region passes the role gate and hits the bounds check.
insert into auth.users (
  id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values (
  'bbbbbbbb-bbbb-4ccc-8ddd-120000000001','authenticated','authenticated',
  'px-editor@test.local', crypt('x', gen_salt('bf')), now(), '{}', '{}', now(), now()
);
insert into public.staff (user_id, display_name, role, active) values
  ('bbbbbbbb-bbbb-4ccc-8ddd-120000000001', 'PX Editor', 'editor', true);

select set_config('request.jwt.claim.sub', 'bbbbbbbb-bbbb-4ccc-8ddd-120000000001', true);
select set_config('request.jwt.claim.role', 'authenticated', true);
set local role authenticated;

select throws_ok(
  $$select public.fn_admin_upsert_region(
     'aaaaaaaa-bbbb-4ccc-8ddd-000000000001',
     'Farmington',
     'farmington',
     'America/Denver',
     'POINT(-111.92 40.96)',
     null
   )$$,
  '22023',
  'region bounds are required',
  'fn_admin_upsert_region rejects null bounds'
);

reset role;
select set_config('request.jwt.claim.role', 'service_role', true);
select set_config('request.jwt.claim.sub', '', true);

-- Isolate: hide every live build, then control fixtures.
update public.pack_builds set live = false;

-- Temporarily allow null bounds to exercise the grove-union fallback path.
alter table public.regions alter column bounds drop not null;

update public.regions
   set bounds = null
 where id = 'aaaaaaaa-bbbb-4ccc-8ddd-000000000001';

insert into public.pack_builds (
  scope, scope_id, version, manifest_path, manifest_sha256, asset_hashes, bytes_total,
  live, bbox
) values (
  'region',
  'aaaaaaaa-bbbb-4ccc-8ddd-000000000001',
  501,
  'packs/region/test/px-null.json',
  repeat('d', 64),
  '{}',
  4,
  true,
  null
);

insert into public.pack_builds (
  scope, scope_id, version, manifest_path, manifest_sha256, asset_hashes, bytes_total,
  live, release_id, bbox
) values (
  'grove',
  'aaaaaaaa-bbbb-4ccc-8ddd-000000000010',
  502,
  'packs/grove/test/px-fallback.json',
  repeat('e', 64),
  '{}',
  5,
  true,
  'aaaaaaaa-bbbb-4ccc-8ddd-0000000000e0',
  array[-111.95, 40.95, -111.90, 40.98]::double precision[]
);

select ok(
  (
    select (e->'bbox'->>0)::float8 = -111.95
       and (e->'bbox'->>1)::float8 = 40.95
       and (e->'bbox'->>2)::float8 = -111.90
       and (e->'bbox'->>3)::float8 = 40.98
    from jsonb_array_elements(public.get_pack_index()) e
    where e->>'scope' = 'region'
      and e->>'id' = 'aaaaaaaa-bbbb-4ccc-8ddd-000000000001'
  ),
  'region with null bounds uses union of live grove bboxes'
);

select ok(
  (
    select bool_and(
      jsonb_typeof(e->'bbox') = 'array'
      and jsonb_array_length(e->'bbox') = 4
      and jsonb_typeof(e->'bbox'->0) = 'number'
    )
    from jsonb_array_elements(public.get_pack_index()) e
  ),
  'every get_pack_index entry has a 4-number bbox'
);

-- No live grove bboxes → omit the region entry
update public.pack_builds set live = false where scope = 'grove';

select ok(
  (
    select count(*) = 0
    from jsonb_array_elements(public.get_pack_index()) e
    where e->>'scope' = 'region'
      and e->>'id' = 'aaaaaaaa-bbbb-4ccc-8ddd-000000000001'
  ),
  'region with null bounds and no grove bbox fallback is omitted'
);

select * from finish();
rollback;
