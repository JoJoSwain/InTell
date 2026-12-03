-- M3a demo seed (DATA_MODEL §15 + M3a-plan §9 + review A25 / C4 / R5).
-- Geometry from supabase/seed-geometry.sql (sql_paths runs it first).
-- Synthetic test tones only — never real stories or wildlife recordings.
-- M7 kit AAC (wind/water/birds, stems, motifs, beacon) is seed/CI/local only:
-- never publish to hosted staging, never label as Replaceplace content.
-- Audio metadata must match supabase/seed-media.json exactly.
--
-- C4 stable UUIDs (pack-integration DEMO / pgTAP):
--   region ............... aaaaaaaa-bbbb-4ccc-8ddd-000000000001
--   farmington grove ..... aaaaaaaa-bbbb-4ccc-8ddd-000000000010
--   frag4 ................ aaaaaaaa-bbbb-4ccc-8ddd-000000000033
--   frag8 ................ aaaaaaaa-bbbb-4ccc-8ddd-000000000037  (standard, Day-only versions)
--   frag9 ................ aaaaaaaa-bbbb-4ccc-8ddd-000000000038  (physical DEM00001)
--   frag10 ............... aaaaaaaa-bbbb-4ccc-8ddd-000000000039
--   frag4 rev1 ........... aaaaaaaa-bbbb-4ccc-8ddd-000000000043
--   frag4 rev2 correction  aaaaaaaa-bbbb-4ccc-8ddd-00000000004b
--   frag8 rev1 ........... aaaaaaaa-bbbb-4ccc-8ddd-000000000047
--   frag9 rev1 ........... aaaaaaaa-bbbb-4ccc-8ddd-000000000048
--   frag10 rev1 .......... aaaaaaaa-bbbb-4ccc-8ddd-000000000049
--   frag10 rev2 contingency aaaaaaaa-bbbb-4ccc-8ddd-00000000004a
--   second grove ......... aaaaaaaa-bbbb-4ccc-8ddd-0000000000c0
--   bridge fragment ...... aaaaaaaa-bbbb-4ccc-8ddd-0000000000c1
--   second-grove frag2 ... aaaaaaaa-bbbb-4ccc-8ddd-0000000000c2
--   published release .... aaaaaaaa-bbbb-4ccc-8ddd-0000000000e0
--   draft release ........ aaaaaaaa-bbbb-4ccc-8ddd-0000000000e1
--
-- Portrait image_assets use deterministic placeholder shas; tools/seed-media-upload.mjs
-- uploads the matching 1×1 PNGs to staging-images after db reset.

create or replace function pg_temp.add_prereq_group(
  p_id uuid,
  p_fragment_id uuid,
  p_sort_order int,
  p_members uuid[]
) returns void
language plpgsql
as $$
declare
  i int;
begin
  insert into public.fragment_prereq_groups (id, fragment_id, sort_order)
  values (p_id, p_fragment_id, p_sort_order);

  for i in 1 .. coalesce(array_length(p_members, 1), 0) loop
    insert into public.fragment_prereq_members (group_id, requires_fragment_id, sort_order)
    values (p_id, p_members[i], i - 1);
  end loop;
end;
$$;

do $seed$
declare
  ---------------------------------------------------------------------------
  -- Fixed UUIDs (RFC 4122 v4-shaped) for pgTAP / pack tests
  ---------------------------------------------------------------------------
  c_region_id              constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-000000000001';

  c_grove_id               constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-000000000010';
  c_grove_ogden_id         constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-000000000002';
  c_grove_pia_id           constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-000000000003';
  c_grove2_id              constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-0000000000c0';

  c_thread_id              constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-000000000016';

  c_char_a_id              constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-000000000020';
  c_char_b_id              constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-000000000021';
  c_portrait_a_id          constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-000000000140';
  c_portrait_b_id          constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-000000000141';

  c_frag1_id               constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-000000000030';
  c_frag2_id               constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-000000000031';
  c_frag3_id               constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-000000000032';
  c_frag4_id               constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-000000000033';
  c_frag5_id               constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-000000000034';
  c_frag6_id               constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-000000000035';
  c_frag7_id               constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-000000000036';
  c_frag8_id               constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-000000000037';
  c_frag9_id               constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-000000000038';
  c_frag10_id              constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-000000000039';

  c_g2_frag1_id            constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-0000000000c1';
  c_g2_frag2_id            constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-0000000000c2';

  c_rev_f1_id              constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-000000000040';
  c_rev_f2_id              constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-000000000041';
  c_rev_f3_id              constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-000000000042';
  c_rev_f4_id              constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-000000000043';
  c_rev_f4b_id             constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-00000000004b';
  c_rev_f5_id              constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-000000000044';
  c_rev_f6_id              constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-000000000045';
  c_rev_f7_id              constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-000000000046';
  c_rev_f8_id              constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-000000000047';
  c_rev_f9_id              constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-000000000048';
  c_rev_f10_r1_id          constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-000000000049';
  c_rev_f10_r2_id          constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-00000000004a';
  c_rev_g2_f1_id           constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-0000000000d0';
  c_rev_g2_f2_id           constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-0000000000d1';

  c_question_id            constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-000000000060';

  c_release_published_id   constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-0000000000e0';
  c_release_draft_id       constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-0000000000e1';

  c_amb_marsh_id           constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-000000000080';
  c_amb_urban_id           constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-000000000081';
  c_amb_zone_id            constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-000000000082';
  -- Placeholder profiles for landcover class mapping (no audio yet — M7).
  c_amb_forest_id          constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-0000000000e2';
  c_amb_scrub_id           constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-0000000000e3';
  c_amb_grass_id           constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-0000000000e4';
  c_amb_field_id           constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-0000000000e5';
  c_layer_marsh_bed_id     constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-000000000083';
  c_layer_marsh_os1_id     constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-000000000084';
  c_layer_marsh_os2_id     constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-000000000085';
  c_layer_urban_bed_id     constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-000000000086';
  c_layer_urban_os1_id     constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-000000000087';
  c_layer_urban_os2_id     constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-000000000088';
  c_layer_marsh_bed_n_id   constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-00000000008d';
  c_layer_marsh_os1_n_id   constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-00000000008e';
  c_layer_marsh_os2_n_id   constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-00000000008f';
  c_layer_urban_bed_n_id   constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-00000000008c';
  c_layer_urban_os1_n_id   constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-000000000093';
  c_layer_urban_os2_n_id   constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-000000000094';

  c_music_zone_id          constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-000000000090';
  c_music_cue_def_day_id   constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-000000000091';
  c_music_cue_br_day_id    constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-000000000092';
  c_music_cue_def_night_id constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-000000000097';
  c_music_cue_br_night_id  constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-000000000098';

  c_stem_def_base_id       constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-00000000009a';
  c_stem_def_layer_id      constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-00000000009b';
  c_stem_br_base_id        constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-00000000009c';
  c_stem_br_layer_id       constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-00000000009d';
  c_stem_def_base_n_id     constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-00000000009e';
  c_stem_def_layer_n_id    constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-00000000009f';
  c_stem_br_base_n_id      constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-0000000000a1';
  c_stem_br_layer_n_id     constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-0000000000a2';

  c_ui_cue_id              constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-0000000000a0';
  c_ui_locked_cue_id       constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-0000000000a1';

  c_pg_f2_0                constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-0000000000b0';
  c_pg_f3_0                constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-0000000000b1';
  c_pg_f4_0                constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-0000000000b2';
  c_pg_f5_0                constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-0000000000b3';
  c_pg_f5_1                constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-0000000000b4';
  c_pg_f6_0                constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-0000000000b5';
  c_pg_f6_1                constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-0000000000b6';
  c_pg_f6_2                constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-0000000000b7';
  c_pg_f6_3                constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-0000000000b8';
  c_pg_f6_4                constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-0000000000b9';
  c_pg_f7_0                constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-0000000000ba';
  c_pg_f8_0                constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-0000000000bb';
  c_pg_f9_0                constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-0000000000bc';
  c_pg_f10_0               constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-0000000000bd';
  c_pg_g2_f1_0             constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-0000000000be';
  c_pg_g2_f2_0             constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-0000000000bf';

  c_asset_narr_f1_id       constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-000000000100';
  c_asset_narr_f2_id       constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-000000000101';
  c_asset_narr_f3_id       constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-000000000102';
  c_asset_narr_f4_id       constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-000000000103';
  c_asset_narr_f5_id       constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-000000000104';
  c_asset_narr_f6_id       constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-000000000105';
  c_asset_narr_f7_id       constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-000000000106';
  c_asset_narr_f8_id       constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-000000000107';
  c_asset_narr_f9_id       constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-000000000108';
  c_asset_narr_f10_id      constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-000000000109';
  c_asset_narr_f10_r2_id   constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-00000000010a';
  c_asset_bed_marsh_id     constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-000000000110';
  c_asset_bed_urban_id     constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-000000000111';
  c_asset_os_marsh1_id     constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-000000000112';
  c_asset_os_marsh2_id     constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-000000000113';
  c_asset_os_urban1_id     constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-000000000114';
  c_asset_os_urban2_id     constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-000000000115';
  c_asset_stem_def_base_id constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-000000000120';
  c_asset_stem_def_lyr_id  constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-000000000121';
  c_asset_stem_br_base_id  constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-000000000122';
  c_asset_stem_br_lyr_id   constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-000000000123';
  c_asset_hush_id          constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-000000000130';
  -- M7-A1 local test kit (AAC)
  c_asset_bed_wind_id      constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-000000000140';
  c_asset_bed_water_id     constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-000000000141';
  c_asset_bed_birds_id     constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-000000000142';
  c_asset_accent_forest_id constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-000000000143';
  c_asset_stem_m7_f_id     constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-000000000144';
  c_asset_stem_m7_t_id     constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-000000000145';
  c_asset_stem_m7_m_id     constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-000000000146';
  c_asset_stem_m7_b_id     constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-000000000147';
  c_asset_motif_day_id     constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-000000000148';
  c_asset_motif_night_id   constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-000000000149';
  c_asset_beacon_id        constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-00000000014a';

  c_layer_forest_bed_id    constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-000000000160';
  c_layer_forest_os_id     constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-000000000161';
  c_layer_forest_bed_n_id  constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-000000000162';
  c_layer_forest_os_n_id   constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-000000000163';
  c_music_cue_m7_day_id    constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-000000000164';
  c_music_cue_m7_night_id  constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-000000000165';
  c_stem_m7_f_day_id       constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-000000000166';
  c_stem_m7_t_day_id       constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-000000000167';
  c_stem_m7_m_day_id       constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-000000000168';
  c_stem_m7_b_day_id       constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-000000000169';
  c_stem_m7_f_night_id     constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-00000000016a';
  c_stem_m7_t_night_id     constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-00000000016b';
  c_stem_m7_m_night_id     constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-00000000016c';
  c_stem_m7_b_night_id     constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-00000000016d';
  c_gsc_motif_day_id       constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-00000000016e';
  c_gsc_motif_night_id     constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-00000000016f';
  c_gsc_beacon_root_id     constant uuid := 'aaaaaaaa-bbbb-4ccc-8ddd-000000000170';

  v_region_bounds          extensions.geography(Polygon, 4326);
  v_ambience_poly          extensions.geography(Polygon, 4326);
  v_music_poly             extensions.geography(Polygon, 4326);
  v_sun_reference          extensions.geography(Point, 4326);

  v_pt_frag1               extensions.geography(Point, 4326);
  v_pt_frag2               extensions.geography(Point, 4326);
  v_pt_frag3               extensions.geography(Point, 4326);
  v_pt_frag4               extensions.geography(Point, 4326);
  v_pt_frag5               extensions.geography(Point, 4326);
  v_pt_frag6               extensions.geography(Point, 4326);
  v_pt_frag7               extensions.geography(Point, 4326);
  v_pt_frag8               extensions.geography(Point, 4326);
  v_pt_frag9               extensions.geography(Point, 4326);
  v_pt_frag10              extensions.geography(Point, 4326);
  v_pt_g2_frag1            extensions.geography(Point, 4326);
  v_pt_g2_frag2            extensions.geography(Point, 4326);

  v_commit                 jsonb;
  v_lng_offset             double precision := 0.00357; -- ~300 m east at ~41°N
begin
  select geog into strict v_region_bounds  from public._seed_geometry where key = 'region_bounds';
  select geog into strict v_ambience_poly  from public._seed_geometry where key = 'ambience_marsh';
  select geog into strict v_music_poly     from public._seed_geometry where key = 'music_zone';

  select geog into strict v_pt_frag1  from public._seed_geometry where key = 'frag1';
  select geog into strict v_pt_frag2  from public._seed_geometry where key = 'frag2';
  select geog into strict v_pt_frag3  from public._seed_geometry where key = 'frag3';
  select geog into strict v_pt_frag4  from public._seed_geometry where key = 'frag4';
  select geog into strict v_pt_frag5  from public._seed_geometry where key = 'frag5';
  select geog into strict v_pt_frag6  from public._seed_geometry where key = 'frag6';
  select geog into strict v_pt_frag7  from public._seed_geometry where key = 'frag7';
  select geog into strict v_pt_frag8  from public._seed_geometry where key = 'frag8';
  select geog into strict v_pt_frag9  from public._seed_geometry where key = 'frag9';
  select geog into strict v_pt_frag10 from public._seed_geometry where key = 'frag10';

  v_pt_g2_frag1 := extensions.ST_Translate(v_pt_frag1::geometry, v_lng_offset, 0)::extensions.geography;
  v_pt_g2_frag2 := extensions.ST_Translate(v_pt_frag7::geometry, v_lng_offset, 0.0003)::extensions.geography;

  v_sun_reference := extensions.ST_SetSRID(
    extensions.ST_MakePoint(-111.92, 40.96), 4326
  )::extensions.geography;

  ---------------------------------------------------------------------------
  -- Region
  ---------------------------------------------------------------------------
  insert into public.regions (id, slug, name, timezone, sun_reference, bounds, pack_version)
  values (
    c_region_id,
    'wasatch-front',
    'Wasatch Front',
    'America/Denver',
    v_sun_reference,
    v_region_bounds,
    0
  );

  insert into public.journal_terms (version, body, effective_at)
  values (
    1,
    '{"en":"Demo journal terms v1. Synthetic test content only."}'::jsonb,
    timestamptz '2020-01-01 00:00:00+00'
  );

  ---------------------------------------------------------------------------
  -- Image assets (1×1 PNG placeholders)
  ---------------------------------------------------------------------------
  insert into public.image_assets (
    id, sha256, ext, bytes, width, height, title, alt_text, staging_path, is_public
  ) values
    (c_portrait_a_id,
     'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
     'png', 68, 1, 1,
     'TEST portrait — River (1×1 placeholder)',
     '{"en":"Placeholder portrait for demo character River."}'::jsonb,
     'staging-images/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.png',
     false),
    (c_portrait_b_id,
     'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
     'png', 68, 1, 1,
     'TEST portrait — Keeper (1×1 placeholder)',
     '{"en":"Placeholder portrait for demo character Keeper."}'::jsonb,
     'staging-images/bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb.png',
     false);

  ---------------------------------------------------------------------------
  -- Audio assets (exact values from supabase/seed-media.json; no source column)
  ---------------------------------------------------------------------------
  insert into public.audio_assets (
    id, kind, sha256, ext, bytes, duration_ms, channels, sample_rate,
    loudness_lufs, loop_start_ms, loop_end_ms, title, tags, staging_path, is_public
  ) values
    (c_asset_narr_f1_id, 'narration',
     '3576ba8f5052331dca2a180f299e084d0b3ef891e0a7ebe711cd54f38981e88b',
     'wav', 176444, 2000, 1, 44100, -16, null, null,
     'TEST tone — narration frag1', '{}',
     'staging-audio/3576ba8f5052331dca2a180f299e084d0b3ef891e0a7ebe711cd54f38981e88b.wav', false),
    (c_asset_narr_f2_id, 'narration',
     '70f1e568e7c75e66b93ef5963d048761e111333e1f67becb5663c766f74c2ae7',
     'wav', 176444, 2000, 1, 44100, -16, null, null,
     'TEST tone — narration frag2', '{}',
     'staging-audio/70f1e568e7c75e66b93ef5963d048761e111333e1f67becb5663c766f74c2ae7.wav', false),
    (c_asset_narr_f3_id, 'narration',
     'd3a8ae92d84c428d70cda57916fc6597fbae5b5953953fb2679b7f54833155a3',
     'wav', 176444, 2000, 1, 44100, -16, null, null,
     'TEST tone — narration frag3', '{}',
     'staging-audio/d3a8ae92d84c428d70cda57916fc6597fbae5b5953953fb2679b7f54833155a3.wav', false),
    (c_asset_narr_f4_id, 'narration',
     '56bf2aee6f44f93dacfad0bbb51b522b0becad55d0a3aa01108f9f6fc8440b59',
     'wav', 176444, 2000, 1, 44100, -16, null, null,
     'TEST tone — narration frag4', '{}',
     'staging-audio/56bf2aee6f44f93dacfad0bbb51b522b0becad55d0a3aa01108f9f6fc8440b59.wav', false),
    (c_asset_narr_f5_id, 'narration',
     'c7474307853655023e674929b79ee85253523e5f5996e36c6e02c0550a1ce586',
     'wav', 176444, 2000, 1, 44100, -16, null, null,
     'TEST tone — narration frag5', '{}',
     'staging-audio/c7474307853655023e674929b79ee85253523e5f5996e36c6e02c0550a1ce586.wav', false),
    (c_asset_narr_f6_id, 'narration',
     '8979653040ba033d7fb66c8a178b6c2572fbb7a814f9ed0ec68485e2cad72b02',
     'wav', 176444, 2000, 1, 44100, -16, null, null,
     'TEST tone — narration frag6', '{}',
     'staging-audio/8979653040ba033d7fb66c8a178b6c2572fbb7a814f9ed0ec68485e2cad72b02.wav', false),
    (c_asset_narr_f7_id, 'narration',
     '6ff8280f32a08dcb5b7b39dd4f9f3a96ffd74b85f14aae2af985a04fa2186efe',
     'wav', 176444, 2000, 1, 44100, -16, null, null,
     'TEST tone — narration frag7', '{}',
     'staging-audio/6ff8280f32a08dcb5b7b39dd4f9f3a96ffd74b85f14aae2af985a04fa2186efe.wav', false),
    (c_asset_narr_f8_id, 'narration',
     '430feddba090436faf8c6f7e3a986c0b76c309b523533ba8011aa4a4db8af217',
     'wav', 176444, 2000, 1, 44100, -16, null, null,
     'TEST tone — narration frag8', '{}',
     'staging-audio/430feddba090436faf8c6f7e3a986c0b76c309b523533ba8011aa4a4db8af217.wav', false),
    (c_asset_narr_f9_id, 'narration',
     'c7ab860a7db67c8d298af3b2758291499acbcf5cb520f3dbb66bb17b3aa50f1e',
     'wav', 176444, 2000, 1, 44100, -16, null, null,
     'TEST tone — narration frag9 (physical)', '{}',
     'staging-audio/c7ab860a7db67c8d298af3b2758291499acbcf5cb520f3dbb66bb17b3aa50f1e.wav', false),
    (c_asset_narr_f10_id, 'narration',
     '591dcfcbff07cdcfceba48237625356e529f431fbbdf29c4c9277ac7950e0add',
     'wav', 176444, 2000, 1, 44100, -16, null, null,
     'TEST tone — narration frag10 rev1', '{}',
     'staging-audio/591dcfcbff07cdcfceba48237625356e529f431fbbdf29c4c9277ac7950e0add.wav', false),
    (c_asset_narr_f10_r2_id, 'narration',
     '95dcd251db2dcf2d076697a32b5be1ae3d3a47bc68dfcff67583daf34426fba1',
     'wav', 176444, 2000, 1, 44100, -16, null, null,
     'TEST tone — narration frag10 rev2 (contingency)', '{}',
     'staging-audio/95dcd251db2dcf2d076697a32b5be1ae3d3a47bc68dfcff67583daf34426fba1.wav', false),
    (c_asset_bed_marsh_id, 'sfx_bed',
     'f384397cef9c76b20b004403e804768a5164cad7be43ca57c06b795c5933cac7',
     'wav', 352844, 4000, 2, 22050, -30, 0, 4000,
     'TEST tone — marsh bed', '{marsh,bed,test}',
     'staging-audio/f384397cef9c76b20b004403e804768a5164cad7be43ca57c06b795c5933cac7.wav', false),
    (c_asset_bed_urban_id, 'sfx_bed',
     '11b23859a2dad1c63ae96a92f4879c85e29335cd509166aca4f0e0ed2ab32fd4',
     'wav', 352844, 4000, 2, 22050, -30, 0, 4000,
     'TEST tone — urban bed', '{urban,bed,test}',
     'staging-audio/11b23859a2dad1c63ae96a92f4879c85e29335cd509166aca4f0e0ed2ab32fd4.wav', false),
    (c_asset_os_marsh1_id, 'sfx_oneshot',
     '41db393d34a899b59601eba2c417ee44aaba014a8a8b881995cb9dbca9354d4c',
     'wav', 26504, 300, 1, 44100, -24, null, null,
     'TEST tone — marsh oneshot 1', '{marsh,oneshot,test}',
     'staging-audio/41db393d34a899b59601eba2c417ee44aaba014a8a8b881995cb9dbca9354d4c.wav', false),
    (c_asset_os_marsh2_id, 'sfx_oneshot',
     'c795fb1f891379fe7b95391b3e011046a64688080dd4ae30908ad490f37f1f22',
     'wav', 26504, 300, 1, 44100, -24, null, null,
     'TEST tone — marsh oneshot 2', '{marsh,oneshot,test}',
     'staging-audio/c795fb1f891379fe7b95391b3e011046a64688080dd4ae30908ad490f37f1f22.wav', false),
    (c_asset_os_urban1_id, 'sfx_oneshot',
     '06c48420a1b8496c251b6ba888b4abe47ff96535f77fd244bc29634e6aa46e17',
     'wav', 22094, 250, 1, 44100, -24, null, null,
     'TEST tone — urban oneshot 1', '{urban,oneshot,test}',
     'staging-audio/06c48420a1b8496c251b6ba888b4abe47ff96535f77fd244bc29634e6aa46e17.wav', false),
    (c_asset_os_urban2_id, 'sfx_oneshot',
     'fc64ad1de902bf9ac21c334de4917be4adf76337b5a0e16f503df2aa01e4030c',
     'wav', 22094, 250, 1, 44100, -24, null, null,
     'TEST tone — urban oneshot 2', '{urban,oneshot,test}',
     'staging-audio/fc64ad1de902bf9ac21c334de4917be4adf76337b5a0e16f503df2aa01e4030c.wav', false),
    (c_asset_stem_def_base_id, 'music_stem',
     '4e8d73245900da065ff33926c9d8d788bdb9bd35b565fbb1a394e0da4dad885d',
     'wav', 1411244, 8000, 2, 44100, -23, 0, 8000,
     'TEST tone — default cue base stem', '{music,stem,test}',
     'staging-audio/4e8d73245900da065ff33926c9d8d788bdb9bd35b565fbb1a394e0da4dad885d.wav', false),
    (c_asset_stem_def_lyr_id, 'music_stem',
     'a3f19e59dfba06a1b42bc813cad4e24e4e07cfd166c11bf71cf519402a4ca9c9',
     'wav', 1411244, 8000, 2, 44100, -23, 0, 8000,
     'TEST tone — default cue layer stem', '{music,stem,test}',
     'staging-audio/a3f19e59dfba06a1b42bc813cad4e24e4e07cfd166c11bf71cf519402a4ca9c9.wav', false),
    (c_asset_stem_br_base_id, 'music_stem',
     '21b7ceac2f101cc8ccccbbb8780b85360e3dfce4062c878fe07ac750ebb627be',
     'wav', 1411244, 8000, 2, 44100, -23, 0, 8000,
     'TEST tone — branch-tier cue base stem', '{music,stem,test}',
     'staging-audio/21b7ceac2f101cc8ccccbbb8780b85360e3dfce4062c878fe07ac750ebb627be.wav', false),
    (c_asset_stem_br_lyr_id, 'music_stem',
     '64390d5a6288cfce700af7ab42cf206316fd13eba2289c348b8aa4e87683ab65',
     'wav', 1411244, 8000, 2, 44100, -23, 0, 8000,
     'TEST tone — branch-tier cue layer stem', '{music,stem,test}',
     'staging-audio/64390d5a6288cfce700af7ab42cf206316fd13eba2289c348b8aa4e87683ab65.wav', false),
    (c_asset_hush_id, 'voice_cue',
     'ede986b4df84259e33113f8400e755cc2820eb8b91bb7ef9070769c65fbce9b1',
     'wav', 88244, 1000, 1, 44100, -18, null, null,
     'TEST tone — hush_listen en', '{hush,ui,test}',
     'staging-audio/ede986b4df84259e33113f8400e755cc2820eb8b91bb7ef9070769c65fbce9b1.wav', false),
    -- M7-A1 kit (AAC @ 44.1 kHz; local/CI only)
    (c_asset_bed_wind_id, 'sfx_bed',
     'ac935d705f84ab99f6ecf9c37743c2d34c5814ed4da0e56c447bc0093242e474',
     'm4a', 325083, 20000, 2, 44100, -30.11, 0, 20000,
     'TEST kit — wind bed (local)', '{m7,kit,bed,test}',
     'staging-audio/ac935d705f84ab99f6ecf9c37743c2d34c5814ed4da0e56c447bc0093242e474.m4a', false),
    (c_asset_bed_water_id, 'sfx_bed',
     'ba9de1365872e18e7ee7eb9145ccba711351666f7960d54c7f8dc411b6573e7d',
     'm4a', 325158, 20000, 2, 44100, -31.37, 0, 20000,
     'TEST kit — water bed (local)', '{m7,kit,bed,test}',
     'staging-audio/ba9de1365872e18e7ee7eb9145ccba711351666f7960d54c7f8dc411b6573e7d.m4a', false),
    (c_asset_bed_birds_id, 'sfx_bed',
     'bad7958260dc8f622677980898a6966ef0c25eb7e7d6e95961aa6cf53433ce57',
     'm4a', 389273, 24000, 2, 44100, -30, 0, 24000,
     'TEST kit — birds bed (local)', '{m7,kit,bed,test}',
     'staging-audio/bad7958260dc8f622677980898a6966ef0c25eb7e7d6e95961aa6cf53433ce57.m4a', false),
    (c_asset_accent_forest_id, 'sfx_oneshot',
     '13c0ae6aec063cf1651a3e5036beec3f1038fc9195d719b3f5116f19d2b2aadb',
     'm4a', 17009, 1000, 1, 44100, -24.02, null, null,
     'TEST kit — forest accent (local)', '{m7,kit,oneshot,test}',
     'staging-audio/13c0ae6aec063cf1651a3e5036beec3f1038fc9195d719b3f5116f19d2b2aadb.m4a', false),
    (c_asset_stem_m7_f_id, 'music_stem',
     '19e0f52b6d069f34f65786e6896cc6415f25173b79964c4cc8cacf63c7d49c28',
     'm4a', 163153, 8000, 2, 44100, -23, 0, 8000,
     'TEST kit — m7 foundation stem (local)', '{m7,kit,stem,test}',
     'staging-audio/19e0f52b6d069f34f65786e6896cc6415f25173b79964c4cc8cacf63c7d49c28.m4a', false),
    (c_asset_stem_m7_t_id, 'music_stem',
     '78d257803f35d90494855d2a76315687c0e7d062f40f02e3e28b78b2bcb91ba5',
     'm4a', 163250, 8000, 2, 44100, -23, 0, 8000,
     'TEST kit — m7 texture stem (local)', '{m7,kit,stem,test}',
     'staging-audio/78d257803f35d90494855d2a76315687c0e7d062f40f02e3e28b78b2bcb91ba5.m4a', false),
    (c_asset_stem_m7_m_id, 'music_stem',
     'aca772aded90b0a594b1d7f258433630d298e6ccc85d36600bef4f0ef3f4fe93',
     'm4a', 163215, 8000, 2, 44100, -23, 0, 8000,
     'TEST kit — m7 melody stem (local)', '{m7,kit,stem,test}',
     'staging-audio/aca772aded90b0a594b1d7f258433630d298e6ccc85d36600bef4f0ef3f4fe93.m4a', false),
    (c_asset_stem_m7_b_id, 'music_stem',
     'da04fda43519f139e85d0da689d21a60a286ff5c7fa15e814bea3d51e76cf55c',
     'm4a', 163471, 8000, 2, 44100, -22.99, 0, 8000,
     'TEST kit — m7 branch stem (local)', '{m7,kit,stem,test}',
     'staging-audio/da04fda43519f139e85d0da689d21a60a286ff5c7fa15e814bea3d51e76cf55c.m4a', false),
    (c_asset_motif_day_id, 'music_moment',
     'ab83b5732cc635c6f408c4600276ebfd374810edc61b67319a16fd40ea595282',
     'm4a', 60939, 3000, 2, 44100, -19.99, null, null,
     'TEST kit — threshold motif day (local)', '{m7,kit,motif,test}',
     'staging-audio/ab83b5732cc635c6f408c4600276ebfd374810edc61b67319a16fd40ea595282.m4a', false),
    (c_asset_motif_night_id, 'music_moment',
     '0cf4c84914124324943e96c6410d68ab28d8fef89c572418ee44a4185dc2f9e1',
     'm4a', 65014, 3200, 2, 44100, -20, null, null,
     'TEST kit — threshold motif night (local)', '{m7,kit,motif,test}',
     'staging-audio/0cf4c84914124324943e96c6410d68ab28d8fef89c572418ee44a4185dc2f9e1.m4a', false),
    (c_asset_beacon_id, 'beacon',
     '8f894d1b3dcf5fba480cecff1fdca1cfe3a6e255160a74ef22979fc804697da6',
     'm4a', 49723, 4000, 1, 44100, -30.01, 0, 4000,
     'TEST kit — beacon loop (local)', '{m7,kit,beacon,test}',
     'staging-audio/8f894d1b3dcf5fba480cecff1fdca1cfe3a6e255160a74ef22979fc804697da6.m4a', false);

  ---------------------------------------------------------------------------
  -- Story-wide thread + characters
  ---------------------------------------------------------------------------
  insert into public.threads (id, title, notes) values
    (c_thread_id, 'Demo wetland thread',
     'Internal notes: placeholder story thread for M3a seed tests.');

  insert into public.characters (
    id, name, notes, public_name, public_intro, portrait_image_id, status,
    has_card, leitmotif_asset_id, leitmotif_description,
    card_role, card_quote, card_quote_fragment_id
  ) values
    (c_char_a_id, 'River', 'Internal notes: demo character A',
     '{"en":"River"}'::jsonb,
     '{"en":"River welcomes you to the refuge."}'::jsonb,
     c_portrait_a_id, 'draft',
     true, c_asset_motif_day_id,
     '{"en":"a rising three-note horn call, warm and hopeful"}'::jsonb,
     '{"en":"[placeholder] Guide"}'::jsonb,
     '{}'::jsonb,
     null),
    (c_char_b_id, 'Keeper', 'Internal notes: demo character B',
     '{"en":"Keeper"}'::jsonb,
     '{"en":"Keeper watches from the buildings."}'::jsonb,
     c_portrait_b_id, 'draft',
     true, c_asset_motif_night_id,
     '{"en":"a low reed motif under evening light"}'::jsonb,
     '{"en":"[placeholder] Watcher"}'::jsonb,
     '{}'::jsonb,
     null);

  ---------------------------------------------------------------------------
  -- Groves (working status draft until publish commit)
  ---------------------------------------------------------------------------
  insert into public.groves (
    id, region_id, slug, name, premise,
    website_url, gatherings_url, allows_speaker_wildlife_sounds,
    growth_cue_id, status, pack_version
  ) values (
    c_grove_id,
    c_region_id,
    'demo',
    '{"en":"Farmington Bird Refuge Grove"}'::jsonb,
    '{"en":"Synthetic test grove for M3a seed and integration tests (Farmington fixture)."}'::jsonb,
    null,
    null,
    false,
    null,
    'draft',
    0
  );

  insert into public.groves (
    id, region_id, slug, name, premise,
    allows_speaker_wildlife_sounds, status, pack_version
  ) values
    (c_grove_ogden_id, c_region_id, 'ogden-nature-center',
     '{"en":"Ogden Nature Center (draft placeholder)"}'::jsonb,
     '{"en":"Draft grove — placeholder geometry only."}'::jsonb,
     false, 'draft', 0),
    (c_grove_pia_id, c_region_id, 'pia-okwai',
     '{"en":"Nature Center at Pia Okwai (draft placeholder)"}'::jsonb,
     '{"en":"Draft grove — placeholder geometry only."}'::jsonb,
     false, 'draft', 0);

  insert into public.groves (
    id, region_id, slug, name, premise,
    allows_speaker_wildlife_sounds, status, pack_version
  ) values (
    c_grove2_id,
    c_region_id,
    'demo-nearby',
    '{"en":"Nearby test grove (bridge prereq)"}'::jsonb,
    '{"en":"Second small grove ~300 m east for cross-grove unlock tests."}'::jsonb,
    false,
    'draft',
    0
  );

  -- Home grove set after groves exist (FK); demo key for ADR 0011 homeGroveKey
  update public.characters
     set home_grove_id = c_grove_id
   where id in (c_char_a_id, c_char_b_id);

  update public.groves
     set music_key = 'E minor', tempo_bpm = 72
   where id = c_grove_id;

  insert into public.grove_journeys (grove_id, mode, passage) values
    (c_grove_id, 'walk', '{"en":"TEST walk journey — on foot to the opening root."}'::jsonb),
    (c_grove_id, 'bike', '{"en":"TEST bike journey — by bike to the opening root."}'::jsonb),
    (c_grove_id, 'transit', '{"en":"TEST transit journey — by transit to the opening root."}'::jsonb);

  ---------------------------------------------------------------------------
  -- Fragments — Farmington (fixture); radii 10.67 m; standard / physical
  ---------------------------------------------------------------------------
  insert into public.fragments (
    id, grove_id, tier, is_ending, title, location, visibility,
    trigger_radius_m, marker_code, story_order, teaser, status
  ) values
    (c_frag1_id, c_grove_id, 'root', false,
     '{"en":"Beginning"}'::jsonb, v_pt_frag1, 'standard',
     10.67, null, 1, '{"en":"Begin near the refuge entrance."}'::jsonb, 'draft'),
    (c_frag2_id, c_grove_id, 'branch', false,
     '{"en":"Buildings 1"}'::jsonb, v_pt_frag2, 'standard',
     10.67, null, 2, '{"en":"Near the education-center buildings."}'::jsonb, 'draft'),
    (c_frag3_id, c_grove_id, 'branch', false,
     '{"en":"Buildings 2"}'::jsonb, v_pt_frag3, 'standard',
     10.67, null, 3, '{"en":"Another stretch by the buildings."}'::jsonb, 'draft'),
    (c_frag4_id, c_grove_id, 'leaf', false,
     '{"en":"Parking Lot 1"}'::jsonb, v_pt_frag4, 'standard',
     10.67, null, 4, '{"en":"A short leaf by the parking lot."}'::jsonb, 'draft'),
    (c_frag5_id, c_grove_id, 'leaf', false,
     '{"en":"Parking Lot 2"}'::jsonb, v_pt_frag5, 'standard',
     10.67, null, 5, '{"en":"AND-test leaf — needs Buildings 1 and 2."}'::jsonb, 'draft'),
    (c_frag6_id, c_grove_id, 'root', true,
     '{"en":"Ending"}'::jsonb, v_pt_frag6, 'standard',
     10.67, null, 6, '{"en":"Root End — same point as Beginning."}'::jsonb, 'draft'),
    (c_frag7_id, c_grove_id, 'root', false,
     '{"en":"Pond"}'::jsonb, v_pt_frag7, 'standard',
     10.67, null, 7, '{"en":"Gated Root Start after the ending."}'::jsonb, 'draft'),
    (c_frag8_id, c_grove_id, 'branch', false,
     '{"en":"Heron Overlook"}'::jsonb, v_pt_frag8, 'standard',
     10.67, null, 8, '{"en":"Standard overlook on the marsh loop (Day-only narration)."}'::jsonb, 'draft'),
    (c_frag9_id, c_grove_id, 'leaf', false,
     '{"en":"Hidden Post"}'::jsonb, v_pt_frag9, 'physical',
     10.67, 'DEM00001', 9, '{"en":"Physical — marker required."}'::jsonb, 'draft'),
    (c_frag10_id, c_grove_id, 'leaf', false,
     '{"en":"Two Ways"}'::jsonb, v_pt_frag10, 'standard',
     10.67, null, 10, '{"en":"OR-test leaf; rev2 is a contingency."}'::jsonb, 'draft');

  insert into public.fragments (
    id, grove_id, tier, is_ending, title, location, visibility,
    trigger_radius_m, story_order, teaser, status
  ) values
    (c_g2_frag1_id, c_grove2_id, 'root', false,
     '{"en":"Bridge Start"}'::jsonb, v_pt_g2_frag1, 'standard',
     10.67, 1, '{"en":"Requires Beginning from the Farmington grove."}'::jsonb, 'draft'),
    (c_g2_frag2_id, c_grove2_id, 'leaf', false,
     '{"en":"Nearby Leaf"}'::jsonb, v_pt_g2_frag2, 'standard',
     10.67, 2, '{"en":"Second fragment in the nearby test grove."}'::jsonb, 'draft');

  insert into public.fragment_characters (
    fragment_id, character_id, introduces, prominence
  ) values
    (c_frag1_id, c_char_a_id, true, 'major'),
    (c_frag2_id, c_char_b_id, true, 'minor'),
    (c_frag3_id, c_char_a_id, false, 'minor'),
    (c_frag4_id, c_char_a_id, false, 'minor'),
    (c_frag5_id, c_char_b_id, false, 'minor'),
    (c_frag6_id, c_char_b_id, false, 'minor');

  -- Three highlights each (unique character_id + fragment_id).
  insert into public.character_highlights (
    character_id, slot, fragment_id, title
  ) values
    (c_char_a_id, 1, c_frag1_id, '{"en":"At the gate"}'::jsonb),
    (c_char_a_id, 2, c_frag3_id, '{"en":"Along the path"}'::jsonb),
    (c_char_a_id, 3, c_frag4_id, '{"en":"Among the reeds"}'::jsonb),
    (c_char_b_id, 1, c_frag2_id, '{"en":"From the buildings"}'::jsonb),
    (c_char_b_id, 2, c_frag5_id, '{"en":"Keeper waits"}'::jsonb),
    (c_char_b_id, 3, c_frag6_id, '{"en":"At the ending"}'::jsonb);

  -- ADR 0011 field-note placeholders (quote + featuring fragment together)
  update public.characters
     set card_quote = '{"en":"[placeholder] Come walk with me."}'::jsonb,
         card_quote_fragment_id = c_frag1_id
   where id = c_char_a_id;
  update public.characters
     set card_quote = '{"en":"[placeholder] I keep the threshold."}'::jsonb,
         card_quote_fragment_id = c_frag2_id
   where id = c_char_b_id;

  ---------------------------------------------------------------------------
  -- Prerequisites
  ---------------------------------------------------------------------------
  perform pg_temp.add_prereq_group(c_pg_f2_0,  c_frag2_id,  0, array[c_frag1_id]);
  perform pg_temp.add_prereq_group(c_pg_f3_0,  c_frag3_id,  0, array[c_frag1_id]);
  perform pg_temp.add_prereq_group(c_pg_f4_0,  c_frag4_id,  0, array[c_frag2_id]);
  perform pg_temp.add_prereq_group(c_pg_f5_0,  c_frag5_id,  0, array[c_frag2_id]);
  perform pg_temp.add_prereq_group(c_pg_f5_1,  c_frag5_id,  1, array[c_frag3_id]);
  perform pg_temp.add_prereq_group(c_pg_f6_0,  c_frag6_id,  0, array[c_frag1_id]);
  perform pg_temp.add_prereq_group(c_pg_f6_1,  c_frag6_id,  1, array[c_frag2_id]);
  perform pg_temp.add_prereq_group(c_pg_f6_2,  c_frag6_id,  2, array[c_frag3_id]);
  perform pg_temp.add_prereq_group(c_pg_f6_3,  c_frag6_id,  3, array[c_frag4_id]);
  perform pg_temp.add_prereq_group(c_pg_f6_4,  c_frag6_id,  4, array[c_frag5_id]);
  perform pg_temp.add_prereq_group(c_pg_f7_0,  c_frag7_id,  0, array[c_frag6_id]);
  perform pg_temp.add_prereq_group(c_pg_f8_0,  c_frag8_id,  0, array[c_frag7_id]);
  perform pg_temp.add_prereq_group(c_pg_f9_0,  c_frag9_id,  0, array[c_frag8_id]);
  perform pg_temp.add_prereq_group(c_pg_f10_0, c_frag10_id, 0, array[c_frag8_id, c_frag9_id]);
  -- cross-grove: bridge requires Farmington frag1
  perform pg_temp.add_prereq_group(c_pg_g2_f1_0, c_g2_frag1_id, 0, array[c_frag1_id]);
  perform pg_temp.add_prereq_group(c_pg_g2_f2_0, c_g2_frag2_id, 0, array[c_g2_frag1_id]);

  ---------------------------------------------------------------------------
  -- Question (story-wide scope)
  ---------------------------------------------------------------------------
  insert into public.questions (
    id, text, anchor_fragment_id, anchor_character_id,
    requires_completed, opens_at, closes_at, status
  ) values (
    c_question_id,
    '{"en":"What did you notice near the buildings?"}'::jsonb,
    c_frag2_id,
    c_char_a_id,
    true,
    now() - interval '1 day',
    now() + interval '60 days',
    'published'
  );

  ---------------------------------------------------------------------------
  -- Revisions (draft) + versions (time_window required)
  ---------------------------------------------------------------------------
  insert into public.fragment_revisions (
    id, fragment_id, revision_no, status, change_kind, change_note, change_teaser
  ) values
    (c_rev_f1_id,     c_frag1_id,     1, 'draft', 'contingency', 'Frag1 r1', '{}'::jsonb),
    (c_rev_f2_id,     c_frag2_id,     1, 'draft', 'contingency', 'Frag2 r1', '{}'::jsonb),
    (c_rev_f3_id,     c_frag3_id,     1, 'draft', 'contingency', 'Frag3 r1', '{}'::jsonb),
    (c_rev_f4_id,     c_frag4_id,     1, 'draft', 'contingency', 'Frag4 r1', '{}'::jsonb),
    (c_rev_f4b_id,    c_frag4_id,     2, 'draft', 'correction',  'Frag4 r2 correction', '{}'::jsonb),
    (c_rev_f5_id,     c_frag5_id,     1, 'draft', 'contingency', 'Frag5 r1', '{}'::jsonb),
    (c_rev_f6_id,     c_frag6_id,     1, 'draft', 'contingency', 'Frag6 r1 Ending', '{}'::jsonb),
    (c_rev_f7_id,     c_frag7_id,     1, 'draft', 'contingency', 'Frag7 r1 Pond', '{}'::jsonb),
    (c_rev_f8_id,     c_frag8_id,     1, 'draft', 'contingency', 'Frag8 r1 standard Day-only', '{}'::jsonb),
    (c_rev_f9_id,     c_frag9_id,     1, 'draft', 'contingency', 'Frag9 r1 physical', '{}'::jsonb),
    (c_rev_f10_r1_id, c_frag10_id,    1, 'draft', 'contingency', 'Frag10 r1', '{}'::jsonb),
    (c_rev_f10_r2_id, c_frag10_id,    2, 'draft', 'contingency', 'Frag10 r2 contingency',
     '{"en":"TEST change teaser — Two Ways contingency after revision 1."}'::jsonb),
    (c_rev_g2_f1_id,  c_g2_frag1_id,  1, 'draft', 'contingency', 'Bridge r1', '{}'::jsonb),
    (c_rev_g2_f2_id,  c_g2_frag2_id,  1, 'draft', 'contingency', 'Nearby leaf r1', '{}'::jsonb);

  insert into public.revision_versions (
    revision_id, language, time_window, narration_asset_id, transcript, other_time_hint
  ) values
    (c_rev_f1_id,     'en', 'day',   c_asset_narr_f1_id,
     'TEST transcript — frag1 Beginning day narration tone.',
     '{"en":"TEST other-time hint — after dusk, Beginning speaks differently."}'::jsonb),
    (c_rev_f1_id,     'en', 'night', c_asset_narr_f1_id,
     'TEST transcript — frag1 Beginning night narration tone.',
     '{"en":"TEST other-time hint — by day, Beginning speaks differently."}'::jsonb),
    (c_rev_f2_id,     'en', 'day',   c_asset_narr_f2_id,     'TEST transcript — frag2 Buildings 1 narration tone.', '{}'::jsonb),
    (c_rev_f3_id,     'en', 'day',   c_asset_narr_f3_id,     'TEST transcript — frag3 Buildings 2 narration tone.', '{}'::jsonb),
    (c_rev_f4_id,     'en', 'day',   c_asset_narr_f4_id,     'TEST transcript — frag4 Parking Lot 1 narration tone.', '{}'::jsonb),
    (c_rev_f4b_id,    'en', 'day',   c_asset_narr_f4_id,     'TEST transcript — frag4 r2 correction narration tone.', '{}'::jsonb),
    (c_rev_f5_id,     'en', 'day',   c_asset_narr_f5_id,     'TEST transcript — frag5 Parking Lot 2 narration tone.', '{}'::jsonb),
    (c_rev_f6_id,     'en', 'day',   c_asset_narr_f6_id,     'TEST transcript — frag6 Ending narration tone.', '{}'::jsonb),
    (c_rev_f7_id,     'en', 'day',   c_asset_narr_f7_id,     'TEST transcript — frag7 Pond narration tone.', '{}'::jsonb),
    (c_rev_f8_id,     'en', 'day',   c_asset_narr_f8_id,     'TEST transcript — frag8 Heron Overlook Day-only narration tone.', '{}'::jsonb),
    (c_rev_f9_id,     'en', 'day',   c_asset_narr_f9_id,     'TEST transcript — frag9 Hidden Post physical narration tone.', '{}'::jsonb),
    (c_rev_f10_r1_id, 'en', 'day',   c_asset_narr_f10_id,    'TEST transcript — frag10 Two Ways rev1 narration tone.', '{}'::jsonb),
    (c_rev_f10_r2_id, 'en', 'day',   c_asset_narr_f10_r2_id, 'TEST transcript — frag10 Two Ways rev2 contingency narration tone.', '{}'::jsonb),
    (c_rev_g2_f1_id,  'en', 'day',   c_asset_narr_f1_id,     'TEST transcript — bridge start narration tone.', '{}'::jsonb),
    (c_rev_g2_f2_id,  'en', 'day',   c_asset_narr_f2_id,     'TEST transcript — nearby leaf narration tone.', '{}'::jsonb);

  ---------------------------------------------------------------------------
  -- Ambience: Day + Night layers
  ---------------------------------------------------------------------------
  insert into public.ambience_profiles (id, region_id, slug, name, description, density) values
    (c_amb_marsh_id, c_region_id, 'marsh', 'Marsh',
     'Demo marsh palette — synthetic tones only', 1.0),
    (c_amb_urban_id, c_region_id, 'urban', 'Urban',
     'Demo urban palette — synthetic tones only', 1.0),
    (c_amb_forest_id, c_region_id, 'forest', 'Forest',
     'M7 local test forest palette — synthetic kit beds (not Replaceplace content)', 1.0),
    (c_amb_scrub_id, c_region_id, 'scrub', 'Scrub',
     'Placeholder scrub profile for NLCD 51–52 (no audio until M7)', 1.0),
    (c_amb_grass_id, c_region_id, 'grass', 'Grass',
     'Placeholder grass profile for NLCD 71–74 (no audio until M7)', 1.0),
    (c_amb_field_id, c_region_id, 'field', 'Field',
     'Placeholder field profile for NLCD 81–82 (no audio until M7)', 1.0);

  insert into public.ambience_layers (
    id, profile_id, name, kind, time_window,
    gain_db_min, gain_db_max, mean_interval_s, min_interval_s,
    max_concurrent, crossfade_ms, speaker_safe, wildlife_call
  ) values
    (c_layer_marsh_bed_id, c_amb_marsh_id, 'Marsh bed', 'bed', 'day',
     -24, -16, null, null, 1, 4000, true, false),
    (c_layer_marsh_os1_id, c_amb_marsh_id, 'Marsh oneshot A', 'oneshot', 'day',
     -20, -12, 14, 5, 2, 4000, true, false),
    (c_layer_marsh_os2_id, c_amb_marsh_id, 'Marsh oneshot B', 'oneshot', 'day',
     -20, -12, 18, 6, 2, 4000, true, false),
    (c_layer_urban_bed_id, c_amb_urban_id, 'Urban bed', 'bed', 'day',
     -24, -16, null, null, 1, 4000, true, false),
    (c_layer_urban_os1_id, c_amb_urban_id, 'Urban oneshot A', 'oneshot', 'day',
     -20, -12, 12, 4, 2, 4000, true, false),
    (c_layer_urban_os2_id, c_amb_urban_id, 'Urban oneshot B', 'oneshot', 'day',
     -20, -12, 16, 5, 2, 4000, true, false),
  (c_layer_marsh_bed_n_id, c_amb_marsh_id, 'Marsh bed (night)', 'bed', 'night',
     -24, -16, null, null, 1, 4000, true, false),
    (c_layer_marsh_os1_n_id, c_amb_marsh_id, 'Marsh oneshot A (night)', 'oneshot', 'night',
     -20, -12, 14, 5, 2, 4000, true, false),
    (c_layer_marsh_os2_n_id, c_amb_marsh_id, 'Marsh oneshot B (night)', 'oneshot', 'night',
     -20, -12, 18, 6, 2, 4000, true, false),
    (c_layer_urban_bed_n_id, c_amb_urban_id, 'Urban bed (night)', 'bed', 'night',
     -24, -16, null, null, 1, 4000, true, false),
    (c_layer_urban_os1_n_id, c_amb_urban_id, 'Urban oneshot A (night)', 'oneshot', 'night',
     -20, -12, 12, 4, 2, 4000, true, false),
    (c_layer_urban_os2_n_id, c_amb_urban_id, 'Urban oneshot B (night)', 'oneshot', 'night',
     -20, -12, 16, 5, 2, 4000, true, false),
    (c_layer_forest_bed_id, c_amb_forest_id, 'Forest beds (day)', 'bed', 'day',
     -24, -16, null, null, 1, 4000, true, false),
    (c_layer_forest_os_id, c_amb_forest_id, 'Forest accent (day)', 'oneshot', 'day',
     -20, -12, 16, 5, 2, 4000, true, false),
    (c_layer_forest_bed_n_id, c_amb_forest_id, 'Forest beds (night)', 'bed', 'night',
     -24, -16, null, null, 1, 4000, true, false),
    (c_layer_forest_os_n_id, c_amb_forest_id, 'Forest accent (night)', 'oneshot', 'night',
     -20, -12, 16, 5, 2, 4000, true, false);

  insert into public.ambience_layer_assets (layer_id, asset_id, weight) values
    (c_layer_marsh_bed_id, c_asset_bed_marsh_id, 1.0),
    (c_layer_marsh_os1_id, c_asset_os_marsh1_id, 1.0),
    (c_layer_marsh_os2_id, c_asset_os_marsh2_id, 1.0),
    (c_layer_urban_bed_id, c_asset_bed_urban_id, 1.0),
    (c_layer_urban_os1_id, c_asset_os_urban1_id, 1.0),
    (c_layer_urban_os2_id, c_asset_os_urban2_id, 1.0),
    (c_layer_marsh_bed_n_id, c_asset_bed_marsh_id, 1.0),
    (c_layer_marsh_os1_n_id, c_asset_os_marsh1_id, 1.0),
    (c_layer_marsh_os2_n_id, c_asset_os_marsh2_id, 1.0),
    (c_layer_urban_bed_n_id, c_asset_bed_urban_id, 1.0),
    (c_layer_urban_os1_n_id, c_asset_os_urban1_id, 1.0),
    (c_layer_urban_os2_n_id, c_asset_os_urban2_id, 1.0),
    (c_layer_forest_bed_id, c_asset_bed_wind_id, 1.0),
    (c_layer_forest_bed_id, c_asset_bed_water_id, 1.0),
    (c_layer_forest_bed_id, c_asset_bed_birds_id, 1.0),
    (c_layer_forest_os_id, c_asset_accent_forest_id, 1.0),
    (c_layer_forest_bed_n_id, c_asset_bed_wind_id, 1.0),
    (c_layer_forest_bed_n_id, c_asset_bed_water_id, 1.0),
    (c_layer_forest_bed_n_id, c_asset_bed_birds_id, 1.0),
    (c_layer_forest_os_n_id, c_asset_accent_forest_id, 1.0);

  insert into public.ambience_zones (
    id, region_id, name, boundary, profile_id, priority, edge_fade_m, status
  ) values (
    c_amb_zone_id,
    c_region_id,
    'Farmington marsh zone',
    v_ambience_poly,
    c_amb_marsh_id,
    100,
    40,
    'draft'
  );

  ---------------------------------------------------------------------------
  -- Music zone + Day/Night cues
  ---------------------------------------------------------------------------
  insert into public.music_zones (
    id, region_id, name, boundary, priority, edge_fade_m, status
  ) values (
    c_music_zone_id,
    c_region_id,
    'Farmington music zone',
    v_music_poly,
    100,
    60,
    'draft'
  );

  insert into public.music_cues (
    id, name, music_zone_id, grove_id, time_window, priority, conditions,
    min_dwell_s, crossfade_ms, status
  ) values
    (c_music_cue_def_day_id, 'Demo default cue (day)',
     c_music_zone_id, null, 'day', 50, '{}'::jsonb, 45, 6000, 'draft'),
    (c_music_cue_br_day_id, 'Demo branch-tier cue (day)',
     c_music_zone_id, null, 'day', 80, '{"tiers":["branch"]}'::jsonb, 45, 6000, 'draft'),
    (c_music_cue_def_night_id, 'Demo default cue (night)',
     c_music_zone_id, null, 'night', 50, '{}'::jsonb, 45, 6000, 'draft'),
    (c_music_cue_br_night_id, 'Demo branch-tier cue (night)',
     c_music_zone_id, null, 'night', 80, '{"tiers":["branch"]}'::jsonb, 45, 6000, 'draft'),
    (c_music_cue_m7_day_id, 'M7 4-stem grove cue (day, local kit)',
     null, c_grove_id, 'day', 60, '{}'::jsonb, 45, 6000, 'draft'),
    (c_music_cue_m7_night_id, 'M7 4-stem grove cue (night, local kit)',
     null, c_grove_id, 'night', 60, '{}'::jsonb, 45, 6000, 'draft');

  insert into public.music_cue_stems (
    id, cue_id, asset_id, role, gain_db, state_gains
  ) values
    (c_stem_def_base_id,  c_music_cue_def_day_id,   c_asset_stem_def_base_id, 'base',  0, '[]'::jsonb),
    (c_stem_def_layer_id, c_music_cue_def_day_id,   c_asset_stem_def_lyr_id,  'layer', -3, '[]'::jsonb),
    (c_stem_br_base_id,   c_music_cue_br_day_id,    c_asset_stem_br_base_id,  'base',  0, '[]'::jsonb),
    (c_stem_br_layer_id,  c_music_cue_br_day_id,    c_asset_stem_br_lyr_id,   'layer', -3, '[]'::jsonb),
    (c_stem_def_base_n_id, c_music_cue_def_night_id, c_asset_stem_def_base_id, 'base',  0, '[]'::jsonb),
    (c_stem_def_layer_n_id, c_music_cue_def_night_id, c_asset_stem_def_lyr_id, 'layer', -3, '[]'::jsonb),
    (c_stem_br_base_n_id,  c_music_cue_br_night_id,  c_asset_stem_br_base_id,  'base',  0, '[]'::jsonb),
    (c_stem_br_layer_n_id, c_music_cue_br_night_id,  c_asset_stem_br_lyr_id,   'layer', -3, '[]'::jsonb),
    (c_stem_m7_f_day_id, c_music_cue_m7_day_id, c_asset_stem_m7_f_id, 'foundation', 0, '[]'::jsonb),
    (c_stem_m7_t_day_id, c_music_cue_m7_day_id, c_asset_stem_m7_t_id, 'texture', -3,
     '[{"when":{"minDepthM":15},"gain_db":0}]'::jsonb),
    (c_stem_m7_m_day_id, c_music_cue_m7_day_id, c_asset_stem_m7_m_id, 'melody', -60,
     '[{"when":{"insideTierBuffer":"root"},"gain_db":0}]'::jsonb),
    (c_stem_m7_b_day_id, c_music_cue_m7_day_id, c_asset_stem_m7_b_id, 'branch', -60,
     '[{"when":{"tiers":["branch"]},"gain_db":0}]'::jsonb),
    (c_stem_m7_f_night_id, c_music_cue_m7_night_id, c_asset_stem_m7_f_id, 'foundation', 0, '[]'::jsonb),
    (c_stem_m7_t_night_id, c_music_cue_m7_night_id, c_asset_stem_m7_t_id, 'texture', -3,
     '[{"when":{"minDepthM":15},"gain_db":0}]'::jsonb),
    (c_stem_m7_m_night_id, c_music_cue_m7_night_id, c_asset_stem_m7_m_id, 'melody', -60,
     '[{"when":{"insideTierBuffer":"root"},"gain_db":0}]'::jsonb),
    (c_stem_m7_b_night_id, c_music_cue_m7_night_id, c_asset_stem_m7_b_id, 'branch', -60,
     '[{"when":{"tiers":["branch"]},"gain_db":0}]'::jsonb);

  insert into public.ui_cues (
    id, region_id, key, language, asset_id, status
  ) values (
    c_ui_cue_id,
    c_region_id,
    'hush_listen',
    'en',
    c_asset_hush_id,
    'draft'
  ), (
    c_ui_locked_cue_id,
    c_region_id,
    'locked_cue',
    'en',
    c_asset_hush_id,
    'draft'
  );

  insert into public.grove_sound_cues (id, grove_id, kind, asset_id) values
    (c_gsc_motif_day_id, c_grove_id, 'threshold_motif_day', c_asset_motif_day_id),
    (c_gsc_motif_night_id, c_grove_id, 'threshold_motif_night', c_asset_motif_night_id),
    (c_gsc_beacon_root_id, c_grove_id, 'beacon_root', c_asset_beacon_id);

  ---------------------------------------------------------------------------
  -- Landcover class → profile + synthetic local grid (no real NLCD)
  ---------------------------------------------------------------------------
  insert into public.landcover_classes (code, name, profile_id) values
    (11, 'Open Water',              c_amb_marsh_id),
    (21, 'Developed, Open Space',   c_amb_urban_id),
    (22, 'Developed, Low Intensity',c_amb_urban_id),
    (23, 'Developed, Medium Intensity', c_amb_urban_id),
    (24, 'Developed, High Intensity',   c_amb_urban_id),
    (41, 'Deciduous Forest',        c_amb_forest_id),
    (42, 'Evergreen Forest',        c_amb_forest_id),
    (43, 'Mixed Forest',            c_amb_forest_id),
    (51, 'Dwarf Scrub',             c_amb_scrub_id),
    (52, 'Shrub/Scrub',             c_amb_scrub_id),
    (71, 'Grassland/Herbaceous',    c_amb_grass_id),
    (72, 'Sedge/Herbaceous',        c_amb_grass_id),
    (73, 'Lichens',                 c_amb_grass_id),
    (74, 'Moss',                    c_amb_grass_id),
    (81, 'Pasture/Hay',             c_amb_field_id),
    (82, 'Cultivated Crops',        c_amb_field_id),
    (90, 'Woody Wetlands',          c_amb_marsh_id),
    (95, 'Emergent Herbaceous Wetlands', c_amb_marsh_id);
  -- 12 (Ice/Snow) and 31 (Barren) intentionally unmapped.

  insert into public.landcover_grids (
    region_id, h3_resolution, source, file_path, version, generated_at, sha
  ) values (
    c_region_id,
    9,
    'M7-A1 synthetic test grid (local/CI only — not NLCD, not Replaceplace content)',
    'staging-audio/landcover/wasatch-front/9d2c2a358bcd4e6dfd0dfb40f56c692ba1ee6ed9d134dc91722c6cdc42ef00e8.json',
    1,
    timestamptz '1970-01-01 00:00:00+00',
    '9d2c2a358bcd4e6dfd0dfb40f56c692ba1ee6ed9d134dc91722c6cdc42ef00e8'
  );

  ---------------------------------------------------------------------------
  -- Releases
  ---------------------------------------------------------------------------
  insert into public.releases (id, name, notes, status) values
    (c_release_published_id,
     'M3a demo publish',
     'Published release covering Farmington + nearby test grove and region palettes.',
     'draft'),
    (c_release_draft_id,
     'M3a preview draft',
     'Empty draft release for admin preview / schedule tests.',
     'draft');

  insert into public.release_items (release_id, entity, entity_id) values
    -- groves
    (c_release_published_id, 'grove', c_grove_id),
    (c_release_published_id, 'grove', c_grove2_id),
    -- fragments (Farmington)
    (c_release_published_id, 'fragment', c_frag1_id),
    (c_release_published_id, 'fragment', c_frag2_id),
    (c_release_published_id, 'fragment', c_frag3_id),
    (c_release_published_id, 'fragment', c_frag4_id),
    (c_release_published_id, 'fragment', c_frag5_id),
    (c_release_published_id, 'fragment', c_frag6_id),
    (c_release_published_id, 'fragment', c_frag7_id),
    (c_release_published_id, 'fragment', c_frag8_id),
    (c_release_published_id, 'fragment', c_frag9_id),
    (c_release_published_id, 'fragment', c_frag10_id),
  (c_release_published_id, 'fragment', c_g2_frag1_id),
    (c_release_published_id, 'fragment', c_g2_frag2_id),
    -- revisions
    (c_release_published_id, 'revision', c_rev_f1_id),
    (c_release_published_id, 'revision', c_rev_f2_id),
    (c_release_published_id, 'revision', c_rev_f3_id),
    (c_release_published_id, 'revision', c_rev_f4_id),
    (c_release_published_id, 'revision', c_rev_f4b_id),
    (c_release_published_id, 'revision', c_rev_f5_id),
    (c_release_published_id, 'revision', c_rev_f6_id),
    (c_release_published_id, 'revision', c_rev_f7_id),
    (c_release_published_id, 'revision', c_rev_f8_id),
    (c_release_published_id, 'revision', c_rev_f9_id),
    (c_release_published_id, 'revision', c_rev_f10_r1_id),
    (c_release_published_id, 'revision', c_rev_f10_r2_id),
    (c_release_published_id, 'revision', c_rev_g2_f1_id),
    (c_release_published_id, 'revision', c_rev_g2_f2_id),
    -- characters + portraits
    (c_release_published_id, 'character', c_char_a_id),
    (c_release_published_id, 'character', c_char_b_id),
    (c_release_published_id, 'image', c_portrait_a_id),
    (c_release_published_id, 'image', c_portrait_b_id),
    -- region sound
    (c_release_published_id, 'ambience_profile', c_amb_marsh_id),
    (c_release_published_id, 'ambience_profile', c_amb_urban_id),
    (c_release_published_id, 'ambience_profile', c_amb_forest_id),
    (c_release_published_id, 'ambience_zone', c_amb_zone_id),
    (c_release_published_id, 'music_zone', c_music_zone_id),
    (c_release_published_id, 'music_cue', c_music_cue_def_day_id),
    (c_release_published_id, 'music_cue', c_music_cue_br_day_id),
    (c_release_published_id, 'music_cue', c_music_cue_def_night_id),
    (c_release_published_id, 'music_cue', c_music_cue_br_night_id),
    (c_release_published_id, 'music_cue', c_music_cue_m7_day_id),
    (c_release_published_id, 'music_cue', c_music_cue_m7_night_id),
    (c_release_published_id, 'ui_cue', c_ui_cue_id),
    (c_release_published_id, 'ui_cue', c_ui_locked_cue_id);

  ---------------------------------------------------------------------------
  -- Publish commit (snapshots + queued rebuild_pack jobs)
  ---------------------------------------------------------------------------
  perform set_config('request.jwt.claim.role', 'service_role', true);
  v_commit := public.fn_publish_commit(c_release_published_id);
  if coalesce((v_commit->>'ok')::boolean, false) is not true then
    raise exception 'seed fn_publish_commit failed: %', v_commit::text;
  end if;

  drop table if exists public._seed_geometry;
end;
$seed$;