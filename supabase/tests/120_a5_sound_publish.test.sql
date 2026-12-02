-- A5 / SOUND-V2 Part 2: sound publish helpers (TRANSIENT, STEMS_OVER_MAX; resolve/growth retired)

begin;
select plan(5);

select has_function('public', 'fn_a5_sound_check_issues', array['uuid']);
select has_function('public', 'fn_check_audio_asset', array['public.audio_assets']);

-- Seeded release: no A5 sound errors (locked_cue present; resolve checks retired).
select ok(
  (
    select not exists (
      select 1
      from jsonb_array_elements(public.fn_a5_sound_check_issues(
        'aaaaaaaa-bbbb-4ccc-8ddd-0000000000e0'
      )) e
      where e->>'severity' = 'error'
    )
  ),
  'seed release has no A5 sound errors'
);

select ok(
  (
    select count(*) = 0
    from jsonb_array_elements(public.fn_a5_sound_check_issues(
      'aaaaaaaa-bbbb-4ccc-8ddd-0000000000e0'
    )) e
    where e->>'code' in ('RESOLVE_MISSING', 'RESOLVE_DURATION', 'GROWTH_STEPS_OVER_MAX')
  ),
  'RESOLVE_* and GROWTH_STEPS_OVER_MAX are retired'
);

-- TRANSIENT when crest_factor_db > 20
update public.audio_assets
set crest_factor_db = 21
where id = (
  select narration_asset_id from public.revision_versions limit 1
);

select ok(
  exists (
    select 1
    from public.audio_assets a,
         lateral jsonb_array_elements(public.fn_check_audio_asset(a)) e
    where a.crest_factor_db > 20
      and e->>'code' = 'TRANSIENT'
  ),
  'TRANSIENT warning when crest_factor_db > 20'
);

select * from finish();
rollback;
