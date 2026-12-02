-- SOUND-V2 Part 2 (ADR 0009): grove key/tempo/meter, version fragment music,
-- region locked cue, asset provenance, accent pan mode, publish checks.

-- ---------------------------------------------------------------------------
-- Columns
-- ---------------------------------------------------------------------------
alter table public.groves
  add column if not exists music_key text,
  add column if not exists tempo_bpm numeric
    check (tempo_bpm is null or (tempo_bpm >= 40 and tempo_bpm <= 200)),
  add column if not exists meter_beats int not null default 4
    check (meter_beats > 0);

alter table public.revision_versions
  add column if not exists chord_asset_id uuid references public.audio_assets(id);

alter table public.audio_assets
  add column if not exists provenance jsonb;

alter table public.ambience_layers
  add column if not exists pan_mode text not null default 'range'
    check (pan_mode in ('range', 'sides')),
  add column if not exists pan_amount numeric(3,2) not null default 0.80
    check (pan_amount >= 0 and pan_amount <= 1);

-- ui_cues.key: allow locked_cue alongside hush_listen
alter table public.ui_cues drop constraint if exists ui_cues_key_check;
alter table public.ui_cues
  add constraint ui_cues_key_check check (key in ('hush_listen', 'locked_cue'));

-- ---------------------------------------------------------------------------
-- Duplicate ambience RPCs: copy pan_mode / pan_amount
-- ---------------------------------------------------------------------------
create or replace function public.fn_duplicate_ambience_profile(
  p_source_id uuid,
  p_new_slug text,
  p_new_name text
)
returns uuid
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  v_src public.ambience_profiles%rowtype;
  v_new_id uuid;
  v_layer public.ambience_layers%rowtype;
  v_new_layer_id uuid;
begin
  if p_source_id is null or nullif(trim(p_new_slug), '') is null
     or nullif(trim(p_new_name), '') is null then
    raise exception 'source, slug and name required' using errcode = '22023';
  end if;

  select * into v_src from public.ambience_profiles where id = p_source_id;
  if not found then
    raise exception 'source profile not found' using errcode = 'P0002';
  end if;

  insert into public.ambience_profiles (
    region_id, slug, name, description, density
  ) values (
    v_src.region_id,
    trim(p_new_slug),
    trim(p_new_name),
    v_src.description,
    v_src.density
  )
  returning id into v_new_id;

  for v_layer in
    select * from public.ambience_layers where profile_id = p_source_id
  loop
    insert into public.ambience_layers (
      profile_id, name, kind,
      gain_db_min, gain_db_max, pan_min, pan_max,
      pan_mode, pan_amount,
      pitch_cents_min, pitch_cents_max,
      mean_interval_s, min_interval_s, max_concurrent, no_repeat_last,
      crossfade_ms, months, speaker_safe, wildlife_call, nesting_mute_months,
      time_window
    ) values (
      v_new_id, v_layer.name, v_layer.kind,
      v_layer.gain_db_min, v_layer.gain_db_max, v_layer.pan_min, v_layer.pan_max,
      v_layer.pan_mode, v_layer.pan_amount,
      v_layer.pitch_cents_min, v_layer.pitch_cents_max,
      v_layer.mean_interval_s, v_layer.min_interval_s, v_layer.max_concurrent,
      v_layer.no_repeat_last, v_layer.crossfade_ms, v_layer.months,
      v_layer.speaker_safe, v_layer.wildlife_call, v_layer.nesting_mute_months,
      v_layer.time_window
    )
    returning id into v_new_layer_id;

    insert into public.ambience_layer_assets (layer_id, asset_id, weight)
    select v_new_layer_id, asset_id, weight
      from public.ambience_layer_assets
     where layer_id = v_layer.id;
  end loop;

  return v_new_id;
end;
$$;

create or replace function public.fn_duplicate_ambience_layer(
  p_source_id uuid
)
returns uuid
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  v_src public.ambience_layers%rowtype;
  v_new_id uuid;
begin
  if p_source_id is null then
    raise exception 'source layer required' using errcode = '22023';
  end if;

  select * into v_src
    from public.ambience_layers
   where id = p_source_id;
  if not found then
    raise exception 'source layer not found' using errcode = 'P0002';
  end if;

  insert into public.ambience_layers (
    profile_id, name, kind,
    gain_db_min, gain_db_max, pan_min, pan_max,
    pan_mode, pan_amount,
    pitch_cents_min, pitch_cents_max,
    mean_interval_s, min_interval_s, max_concurrent, no_repeat_last,
    crossfade_ms, months, speaker_safe, wildlife_call, nesting_mute_months,
    time_window
  ) values (
    v_src.profile_id,
    v_src.name || ' (copy)',
    v_src.kind,
    v_src.gain_db_min, v_src.gain_db_max, v_src.pan_min, v_src.pan_max,
    v_src.pan_mode, v_src.pan_amount,
    v_src.pitch_cents_min, v_src.pitch_cents_max,
    v_src.mean_interval_s, v_src.min_interval_s, v_src.max_concurrent,
    v_src.no_repeat_last, v_src.crossfade_ms, v_src.months,
    v_src.speaker_safe, v_src.wildlife_call, v_src.nesting_mute_months,
    v_src.time_window
  )
  returning id into v_new_id;

  insert into public.ambience_layer_assets (layer_id, asset_id, weight)
  select v_new_id, asset_id, weight
    from public.ambience_layer_assets
   where layer_id = p_source_id;

  return v_new_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- fn_snapshot_projection: grove music + layer pan (body from M8 + Part 2)
-- ---------------------------------------------------------------------------
create or replace function public.fn_snapshot_projection(p_entity text, p_entity_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  result jsonb;
  v_boundary jsonb;
  loc jsonb;
  journeys jsonb;
begin
  if p_entity = 'grove' then
    select coalesce(
      (
        select jsonb_object_agg(j.mode::text, j.passage)
        from public.grove_journeys j
        where j.grove_id = p_entity_id
          and not public.fn_l10n_blank(j.passage)
      ),
      '{}'::jsonb
    ) into journeys;

    select jsonb_strip_nulls(jsonb_build_object(
      'id', g.id,
      'regionId', g.region_id,
      'name', g.name,
      'premise', g.premise,
      'websiteUrl', g.website_url,
      'gatheringsUrl', g.gatherings_url,
      'allowsSpeakerWildlifeSounds', g.allows_speaker_wildlife_sounds,
      'growthCueAssetSha', (select a.sha256 from public.audio_assets a where a.id = g.growth_cue_id),
      'depthBloomTextureM', g.depth_bloom_texture_m,
      'musicKey', g.music_key,
      'tempoBpm', g.tempo_bpm,
      'meterBeats', g.meter_beats,
      'status', g.status,
      'journeys', journeys
    )) into result
    from public.groves g where g.id = p_entity_id;

  elsif p_entity = 'fragment' then
    select extensions.ST_AsGeoJSON(f.location)::jsonb into loc
      from public.fragments f where f.id = p_entity_id;
    select jsonb_strip_nulls(jsonb_build_object(
      'id', f.id,
      'groveId', f.grove_id,
      'tier', f.tier,
      'isEnding', f.is_ending,
      'title', f.title,
      'teaser', f.teaser,
      'location', loc,
      'visibility', f.visibility,
      'triggerRadiusM', case when f.visibility = 'physical' then null else f.trigger_radius_m end,
      'markerHash', case
        when f.visibility = 'physical' and f.marker_code is not null
        then encode(extensions.digest(f.marker_code, 'sha256'), 'hex')
        else null end,
      'storyOrder', f.story_order,
      'status', f.status,
      'beaconAssetSha', (select a.sha256 from public.audio_assets a where a.id = f.beacon_asset_id),
      'resolveAssetSha', (select a.sha256 from public.audio_assets a where a.id = f.resolve_asset_id),
      'teaserLockedAssetSha', (select a.sha256 from public.audio_assets a where a.id = f.teaser_locked_asset_id),
      'requires', coalesce((
        select jsonb_agg(
          jsonb_build_object(
            'sortOrder', g.sort_order,
            'members', (
              select coalesce(jsonb_agg(
                jsonb_build_object('fragmentId', m.requires_fragment_id, 'sortOrder', m.sort_order)
                order by m.sort_order, m.requires_fragment_id
              ), '[]'::jsonb)
              from public.fragment_prereq_members m where m.group_id = g.id
            )
          )
          order by g.sort_order, g.id
        )
        from public.fragment_prereq_groups g where g.fragment_id = f.id
      ), '[]'::jsonb),
      'threadIds', coalesce((
        select jsonb_agg(ft.thread_id order by ft.thread_id)
        from public.fragment_threads ft where ft.fragment_id = f.id
      ), '[]'::jsonb),
      'characters', coalesce((
        select jsonb_agg(
          jsonb_build_object(
            'characterId', fc.character_id,
            'prominence', fc.prominence,
            'introduces', fc.introduces
          )
          order by fc.character_id
        )
        from public.fragment_characters fc where fc.fragment_id = f.id
      ), '[]'::jsonb)
    )) into result
    from public.fragments f where f.id = p_entity_id;

  elsif p_entity = 'character' then
    select jsonb_strip_nulls(jsonb_build_object(
      'id', c.id,
      'publicName', c.public_name,
      'publicIntro', c.public_intro,
      'portraitImageId', c.portrait_image_id,
      'homeGroveId', c.home_grove_id,
      'hasCard', c.has_card,
      'leitmotifAssetId', c.leitmotif_asset_id,
      'leitmotifDescription', c.leitmotif_description,
      'highlights', coalesce((
        select jsonb_agg(
          jsonb_build_object(
            'slot', h.slot,
            'fragmentId', h.fragment_id,
            'title', h.title
          )
          order by h.slot
        )
        from public.character_highlights h
        where h.character_id = c.id
      ), '[]'::jsonb),
      'status', c.status
    )) into result
    from public.characters c where c.id = p_entity_id;

  elsif p_entity = 'image' then
    select jsonb_build_object(
      'id', i.id,
      'sha256', i.sha256,
      'ext', i.ext,
      'bytes', i.bytes,
      'width', i.width,
      'height', i.height,
      'altText', i.alt_text
    ) into result
    from public.image_assets i where i.id = p_entity_id;

  elsif p_entity = 'ambience_profile' then
    select jsonb_build_object(
      'id', p.id,
      'regionId', p.region_id,
      'slug', p.slug,
      'name', p.name,
      'density', p.density,
      'layers', coalesce((
        select jsonb_agg(
          jsonb_build_object(
            'id', l.id,
            'name', l.name,
            'kind', l.kind,
            'timeWindow', l.time_window,
            'wildlifeCall', l.wildlife_call,
            'speakerSafe', l.speaker_safe,
            'months', l.months,
            'nestingMuteMonths', l.nesting_mute_months,
            'gainDbMin', l.gain_db_min,
            'gainDbMax', l.gain_db_max,
            'panMin', l.pan_min,
            'panMax', l.pan_max,
            'panMode', l.pan_mode,
            'panAmount', l.pan_amount,
            'pitchCentsMin', l.pitch_cents_min,
            'pitchCentsMax', l.pitch_cents_max,
            'meanIntervalS', l.mean_interval_s,
            'minIntervalS', l.min_interval_s,
            'maxConcurrent', l.max_concurrent,
            'noRepeatLast', l.no_repeat_last,
            'crossfadeMs', l.crossfade_ms,
            'assetShas', (
              select coalesce(jsonb_agg(a.sha256 order by a.sha256), '[]'::jsonb)
              from public.ambience_layer_assets la
              join public.audio_assets a on a.id = la.asset_id
              where la.layer_id = l.id
            ),
            'assetWeights', (
              select coalesce(jsonb_agg(la.weight order by a.sha256), '[]'::jsonb)
              from public.ambience_layer_assets la
              join public.audio_assets a on a.id = la.asset_id
              where la.layer_id = l.id
            )
          )
          order by l.name, l.id
        )
        from public.ambience_layers l where l.profile_id = p.id
      ), '[]'::jsonb)
    ) into result
    from public.ambience_profiles p where p.id = p_entity_id;

  elsif p_entity = 'ambience_zone' then
    select extensions.ST_AsGeoJSON(z.boundary)::jsonb into v_boundary
      from public.ambience_zones z where z.id = p_entity_id;
    select jsonb_build_object(
      'id', z.id,
      'regionId', z.region_id,
      'name', z.name,
      'boundary', v_boundary,
      'profileId', z.profile_id,
      'profileSlug', p.slug,
      'priority', z.priority,
      'edgeFadeM', z.edge_fade_m,
      'status', z.status
    ) into result
    from public.ambience_zones z
    join public.ambience_profiles p on p.id = z.profile_id
    where z.id = p_entity_id;

  elsif p_entity = 'music_zone' then
    select extensions.ST_AsGeoJSON(z.boundary)::jsonb into v_boundary
      from public.music_zones z where z.id = p_entity_id;
    select jsonb_build_object(
      'id', z.id,
      'regionId', z.region_id,
      'name', z.name,
      'boundary', v_boundary,
      'priority', z.priority,
      'edgeFadeM', z.edge_fade_m,
      'status', z.status
    ) into result
    from public.music_zones z where z.id = p_entity_id;

  elsif p_entity = 'music_cue' then
    select jsonb_strip_nulls(jsonb_build_object(
      'id', c.id,
      'name', c.name,
      'musicZoneId', c.music_zone_id,
      'groveId', c.grove_id,
      'timeWindow', c.time_window,
      'priority', c.priority,
      'conditions', coalesce(c.conditions, '{}'::jsonb),
      'minDwellS', c.min_dwell_s,
      'crossfadeMs', c.crossfade_ms,
      'status', c.status,
      'resolveRootAssetSha', (select a.sha256 from public.audio_assets a where a.id = c.resolve_root_asset_id),
      'resolveBranchAssetSha', (select a.sha256 from public.audio_assets a where a.id = c.resolve_branch_asset_id),
      'resolveLeafAssetSha', (select a.sha256 from public.audio_assets a where a.id = c.resolve_leaf_asset_id),
      'stems', coalesce((
        select jsonb_agg(
          jsonb_build_object(
            'assetSha', a.sha256,
            'role', s.role,
            'gainDb', s.gain_db,
            'stateGains', coalesce(s.state_gains, '[]'::jsonb),
            'loopStartMs', a.loop_start_ms,
            'loopEndMs', a.loop_end_ms,
            'durationMs', a.duration_ms,
            'bytes', a.bytes
          )
          order by s.id
        )
        from public.music_cue_stems s
        join public.audio_assets a on a.id = s.asset_id
        where s.cue_id = c.id
      ), '[]'::jsonb)
    )) into result
    from public.music_cues c where c.id = p_entity_id;

  elsif p_entity = 'ui_cue' then
    select jsonb_build_object(
      'id', u.id,
      'regionId', u.region_id,
      'key', u.key,
      'language', u.language,
      'assetSha', a.sha256,
      'status', u.status
    ) into result
    from public.ui_cues u
    join public.audio_assets a on a.id = u.asset_id
    where u.id = p_entity_id;

  else
    raise exception 'fn_snapshot_projection: unknown entity %', p_entity;
  end if;

  if result is null then
    raise exception 'fn_snapshot_projection: % % not found', p_entity, p_entity_id;
  end if;

  return result;
end;
$$;

revoke all on function public.fn_snapshot_projection(text, uuid) from public, anon, authenticated;
grant execute on function public.fn_snapshot_projection(text, uuid) to service_role;

-- ---------------------------------------------------------------------------
-- Whole-bar helper (20 ms tolerance)
-- ---------------------------------------------------------------------------
create or replace function public.fn_duration_is_whole_bars(
  p_duration_ms int,
  p_tempo_bpm numeric,
  p_meter_beats int default 4,
  p_tol_ms int default 20
)
returns boolean
language sql
immutable
as $$
  select case
    when p_duration_ms is null or p_duration_ms <= 0 then false
    when p_tempo_bpm is null or p_tempo_bpm <= 0 then true
    when coalesce(p_meter_beats, 4) <= 0 then true
    else abs(
      p_duration_ms::numeric
      - round(
          p_duration_ms::numeric
          / ((60000.0 / p_tempo_bpm) * coalesce(p_meter_beats, 4))
        ) * ((60000.0 / p_tempo_bpm) * coalesce(p_meter_beats, 4))
    ) <= coalesce(p_tol_ms, 20)
  end;
$$;

revoke all on function public.fn_duration_is_whole_bars(int, numeric, int, int)
  from public, anon;
grant execute on function public.fn_duration_is_whole_bars(int, numeric, int, int)
  to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- A5 sound checks: drop resolve/growth; add Part 2 codes
-- ---------------------------------------------------------------------------
create or replace function public.fn_a5_sound_check_issues(p_release_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  issues jsonb := '[]'::jsonb;
  cue record;
  stem_count int;
  asset_rec record;
  frag record;
  v_region_id uuid;
  ambience_bytes bigint;
  grove_rec record;
  tier_kind text;
  chord_kind text;
  bar_ok boolean;
begin
  for cue in
    select c.*
    from public.release_items ri
    join public.music_cues c on c.id = ri.entity_id
    where ri.release_id = p_release_id and ri.entity = 'music_cue'
  loop
    select count(*)::int into stem_count
    from public.music_cue_stems s where s.cue_id = cue.id;
    if stem_count > 4 then
      issues := issues || jsonb_build_array(public.fn_check_issue(
        'STEMS_OVER_MAX', 'error', 'cue has more than 4 stems', 'music_cue', cue.id));
    end if;
  end loop;

  -- NARRATION_STEREO
  for frag in
    select f.id as fragment_id, rv.id as version_id, a.id as asset_id
    from public.release_items ri
    join public.fragments f on f.id = ri.entity_id
    join public.fragment_revisions fr on fr.fragment_id = f.id
    join public.revision_versions rv on rv.revision_id = fr.id
    join public.audio_assets a on a.id = rv.narration_asset_id
    where ri.release_id = p_release_id
      and ri.entity = 'fragment'
      and a.kind = 'narration'
      and a.channels = 2
      and not exists (
        select 1 from public.fragment_characters fc where fc.fragment_id = f.id
      )
  loop
    issues := issues || jsonb_build_array(public.fn_check_issue(
      'NARRATION_STEREO', 'warning',
      'stereo narration without linked characters on the fragment',
      'fragment', frag.fragment_id,
      jsonb_build_object('version_id', frag.version_id, 'asset_id', frag.asset_id)));
  end loop;

  -- REGION_AMBIENCE_BUDGET
  for v_region_id in
    select distinct p.region_id
    from public.release_items ri
    join public.ambience_profiles p on p.id = ri.entity_id
    where ri.release_id = p_release_id
      and ri.entity = 'ambience_profile'
      and p.region_id is not null
  loop
    select coalesce(sum(distinct a.bytes), 0)::bigint into ambience_bytes
    from public.ambience_profiles p
    join public.ambience_layers l on l.profile_id = p.id
    join public.ambience_layer_assets la on la.layer_id = l.id
    join public.audio_assets a on a.id = la.asset_id
    where p.region_id = v_region_id;

    if ambience_bytes > (40 * 1024 * 1024) then
      issues := issues || jsonb_build_array(public.fn_check_issue(
        'REGION_AMBIENCE_BUDGET', 'warning',
        'region ambience library over 40 MB',
        'region', v_region_id,
        jsonb_build_object('bytes', ambience_bytes)));
    end if;
  end loop;

  -- CHORD_MISSING: standard/physical fragment with no fragment music and no tier fallback
  for frag in
    select f.id, f.grove_id, f.tier, f.beacon_asset_id
    from public.release_items ri
    join public.fragments f on f.id = ri.entity_id
    where ri.release_id = p_release_id
      and ri.entity = 'fragment'
      and f.status not in ('unpublished')
    union
    select f.id, f.grove_id, f.tier, f.beacon_asset_id
    from public.release_items ri
    join public.groves g on g.id = ri.entity_id
    join public.fragments f on f.grove_id = g.id
    where ri.release_id = p_release_id
      and ri.entity = 'grove'
      and f.status not in ('unpublished')
  loop
    if frag.beacon_asset_id is not null then
      continue;
    end if;
    tier_kind := case frag.tier
      when 'root' then 'beacon_root'
      when 'branch' then 'beacon_branch'
      else 'beacon_leaf'
    end;
    if not exists (
      select 1 from public.grove_sound_cues gsc
      where gsc.grove_id = frag.grove_id and gsc.kind = tier_kind
    ) then
      issues := issues || jsonb_build_array(public.fn_check_issue(
        'CHORD_MISSING', 'warning',
        'fragment has no fragment music and no tier fallback',
        'fragment', frag.id,
        jsonb_build_object('grove_id', frag.grove_id, 'tier', frag.tier)));
    end if;
  end loop;

  -- Version chord_asset_id must be beacon when set
  for asset_rec in
    select rv.id as version_id, fr.fragment_id, rv.chord_asset_id, a.kind
    from public.release_items ri
    join public.fragments f on f.id = ri.entity_id
    join public.fragment_revisions fr on fr.fragment_id = f.id
    join public.revision_versions rv on rv.revision_id = fr.id
    left join public.audio_assets a on a.id = rv.chord_asset_id
    where ri.release_id = p_release_id
      and ri.entity = 'fragment'
      and rv.chord_asset_id is not null
    union
    select rv.id, fr.fragment_id, rv.chord_asset_id, a.kind
    from public.release_items ri
    join public.groves g on g.id = ri.entity_id
    join public.fragments f on f.grove_id = g.id
    join public.fragment_revisions fr on fr.fragment_id = f.id
    join public.revision_versions rv on rv.revision_id = fr.id
    left join public.audio_assets a on a.id = rv.chord_asset_id
    where ri.release_id = p_release_id
      and ri.entity = 'grove'
      and rv.chord_asset_id is not null
  loop
    if asset_rec.kind is distinct from 'beacon' then
      issues := issues || jsonb_build_array(public.fn_check_issue(
        'CHORD_WRONG_KIND', 'error',
        'version fragment music must be kind beacon',
        'fragment', asset_rec.fragment_id,
        jsonb_build_object(
          'version_id', asset_rec.version_id,
          'asset_id', asset_rec.chord_asset_id,
          'kind', asset_rec.kind
        )));
    end if;
  end loop;

  -- MUSIC_NOT_WHOLE_BARS when grove tempo is set
  for grove_rec in
    select g.id, g.tempo_bpm, g.meter_beats
    from public.release_items ri
    join public.groves g on g.id = ri.entity_id
    where ri.release_id = p_release_id
      and ri.entity = 'grove'
      and g.tempo_bpm is not null
    union
    select g.id, g.tempo_bpm, g.meter_beats
    from public.release_items ri
    join public.fragments f on f.id = ri.entity_id
    join public.groves g on g.id = f.grove_id
    where ri.release_id = p_release_id
      and ri.entity = 'fragment'
      and g.tempo_bpm is not null
    union
    select g.id, g.tempo_bpm, g.meter_beats
    from public.release_items ri
    join public.music_cues c on c.id = ri.entity_id
    join public.groves g on g.id = c.grove_id
    where ri.release_id = p_release_id
      and ri.entity = 'music_cue'
      and c.grove_id is not null
      and g.tempo_bpm is not null
  loop
    -- stems on grove cues
    for asset_rec in
      select a.id as asset_id, a.duration_ms, c.id as cue_id
      from public.music_cues c
      join public.music_cue_stems s on s.cue_id = c.id
      join public.audio_assets a on a.id = s.asset_id
      where c.grove_id = grove_rec.id
    loop
      bar_ok := public.fn_duration_is_whole_bars(
        asset_rec.duration_ms, grove_rec.tempo_bpm, grove_rec.meter_beats, 20);
      if not bar_ok then
        issues := issues || jsonb_build_array(public.fn_check_issue(
          'MUSIC_NOT_WHOLE_BARS', 'warning',
          'music stem duration is not a whole number of bars at grove tempo',
          'grove', grove_rec.id,
          jsonb_build_object(
            'asset_id', asset_rec.asset_id,
            'cue_id', asset_rec.cue_id,
            'duration_ms', asset_rec.duration_ms,
            'tempo_bpm', grove_rec.tempo_bpm,
            'meter_beats', grove_rec.meter_beats
          )));
      end if;
    end loop;

    -- fragment music + tier beacons + version chords
    for asset_rec in
      select a.id as asset_id, a.duration_ms, f.id as fragment_id, null::uuid as version_id
      from public.fragments f
      join public.audio_assets a on a.id = f.beacon_asset_id
      where f.grove_id = grove_rec.id
      union all
      select a.id, a.duration_ms, null::uuid, null::uuid
      from public.grove_sound_cues gsc
      join public.audio_assets a on a.id = gsc.asset_id
      where gsc.grove_id = grove_rec.id
        and gsc.kind in ('beacon_root', 'beacon_branch', 'beacon_leaf')
      union all
      select a.id, a.duration_ms, fr.fragment_id, rv.id
      from public.fragments f
      join public.fragment_revisions fr on fr.fragment_id = f.id
      join public.revision_versions rv on rv.revision_id = fr.id
      join public.audio_assets a on a.id = rv.chord_asset_id
      where f.grove_id = grove_rec.id
    loop
      bar_ok := public.fn_duration_is_whole_bars(
        asset_rec.duration_ms, grove_rec.tempo_bpm, grove_rec.meter_beats, 20);
      if not bar_ok then
        issues := issues || jsonb_build_array(public.fn_check_issue(
          'MUSIC_NOT_WHOLE_BARS', 'warning',
          'fragment music duration is not a whole number of bars at grove tempo',
          'grove', grove_rec.id,
          jsonb_build_object(
            'asset_id', asset_rec.asset_id,
            'fragment_id', asset_rec.fragment_id,
            'version_id', asset_rec.version_id,
            'duration_ms', asset_rec.duration_ms,
            'tempo_bpm', grove_rec.tempo_bpm,
            'meter_beats', grove_rec.meter_beats
          )));
      end if;
    end loop;
  end loop;

  -- LOCKED_CUE_MISSING: region with any standard fragment needs locked_cue
  for v_region_id in
    select distinct g.region_id
    from public.release_items ri
    join public.groves g on g.id = ri.entity_id
    where ri.release_id = p_release_id and ri.entity = 'grove'
    union
    select distinct g.region_id
    from public.release_items ri
    join public.fragments f on f.id = ri.entity_id
    join public.groves g on g.id = f.grove_id
    where ri.release_id = p_release_id and ri.entity = 'fragment'
  loop
    if exists (
      select 1
      from public.fragments f
      join public.groves g on g.id = f.grove_id
      where g.region_id = v_region_id
        and f.visibility = 'standard'
        and f.status not in ('unpublished')
    ) and not exists (
      select 1
      from public.ui_cues u
      where u.region_id = v_region_id
        and u.key = 'locked_cue'
        and (
          u.status = 'published'
          or exists (
            select 1
            from public.release_items ri
            where ri.release_id = p_release_id
              and ri.entity = 'ui_cue'
              and ri.entity_id = u.id
          )
        )
    ) then
      issues := issues || jsonb_build_array(public.fn_check_issue(
        'LOCKED_CUE_MISSING', 'error',
        'Record the standard locked line (''Getting closer…'') and set it on the Hush page.',
        'region', v_region_id));
    end if;
  end loop;

  -- locked_cue asset must be voice_cue when present on a touched region
  for asset_rec in
    select u.id as cue_id, u.region_id, a.kind
    from public.ui_cues u
    join public.audio_assets a on a.id = u.asset_id
    where u.key = 'locked_cue'
      and u.region_id in (
        select distinct g.region_id
        from public.release_items ri
        join public.groves g on g.id = ri.entity_id
        where ri.release_id = p_release_id and ri.entity = 'grove'
        union
        select distinct g.region_id
        from public.release_items ri
        join public.fragments f on f.id = ri.entity_id
        join public.groves g on g.id = f.grove_id
        where ri.release_id = p_release_id and ri.entity = 'fragment'
      )
  loop
    if asset_rec.kind is distinct from 'voice_cue' then
      issues := issues || jsonb_build_array(public.fn_check_issue(
        'LOCKED_CUE_WRONG_KIND', 'error',
        'locked_cue must be voice_cue',
        'ui_cue', asset_rec.cue_id,
        jsonb_build_object('region_id', asset_rec.region_id, 'kind', asset_rec.kind)));
    end if;
  end loop;

  return issues;
end;
$$;

revoke all on function public.fn_a5_sound_check_issues(uuid) from public, anon, authenticated;
grant execute on function public.fn_a5_sound_check_issues(uuid) to service_role;
