-- STORY-HISTORY-PLATFORM (ADR 0015): primary character + publish warnings.
-- Pack earlierRevisions / historyAssets are builder+zod (no DB columns).

-- ---------------------------------------------------------------------------
-- fragment_characters.is_primary
-- ---------------------------------------------------------------------------
alter table public.fragment_characters
  add column if not exists is_primary boolean not null default false;

comment on column public.fragment_characters.is_primary is
  'ADR 0015: at most one primary per fragment; history rows live on that card.';

create unique index if not exists fragment_characters_one_primary_per_fragment
  on public.fragment_characters (fragment_id)
  where is_primary;

-- ---------------------------------------------------------------------------
-- fn_set_fragment_characters — accept is_primary
-- ---------------------------------------------------------------------------
create or replace function public.fn_set_fragment_characters(
  p_fragment_id uuid,
  p_links jsonb
)
returns void
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  v_link jsonb;
  v_character_id uuid;
  v_prominence public.character_prominence;
  v_introduces boolean;
  v_is_primary boolean;
  v_primary_count int := 0;
begin
  if p_fragment_id is null then
    raise exception 'fragment_id required' using errcode = '22023';
  end if;

  if p_links is null or jsonb_typeof(p_links) <> 'array' then
    raise exception 'p_links must be a jsonb array' using errcode = '22023';
  end if;

  for v_link in select value from jsonb_array_elements(p_links)
  loop
    if jsonb_typeof(v_link) <> 'object' then
      raise exception 'each character link must be an object' using errcode = '22023';
    end if;
    begin
      v_character_id := (v_link->>'character_id')::uuid;
      v_prominence := (v_link->>'prominence')::public.character_prominence;
      v_introduces := (v_link->>'introduces')::boolean;
      v_is_primary := coalesce((v_link->>'is_primary')::boolean, false);
    exception when others then
      raise exception 'invalid character link shape' using errcode = '22023';
    end;
    if v_character_id is null
       or v_prominence is null
       or v_introduces is null then
      raise exception 'invalid character link shape' using errcode = '22023';
    end if;
    if v_is_primary then
      v_primary_count := v_primary_count + 1;
    end if;
  end loop;

  if v_primary_count > 1 then
    raise exception 'at most one primary character per fragment'
      using errcode = '23505';
  end if;

  delete from public.fragment_characters
   where fragment_id = p_fragment_id;

  for v_link in select value from jsonb_array_elements(p_links)
  loop
    insert into public.fragment_characters (
      fragment_id, character_id, prominence, introduces, is_primary
    ) values (
      p_fragment_id,
      (v_link->>'character_id')::uuid,
      (v_link->>'prominence')::public.character_prominence,
      (v_link->>'introduces')::boolean,
      coalesce((v_link->>'is_primary')::boolean, false)
    );
  end loop;
end;
$$;

revoke all on function public.fn_set_fragment_characters(uuid, jsonb) from public, anon;
grant execute on function public.fn_set_fragment_characters(uuid, jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- Fragment-local checks: primary + empty characters (keep TOO_MANY_CARD_…)
-- ---------------------------------------------------------------------------
create or replace function public.fn_check_fragment_local(p_frag public.fragments)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  failures jsonb := '[]'::jsonb;
  grp record;
  empty_group boolean;
  ctx jsonb;
  v_carded_count int;
  v_carded_names text;
  v_frag_title text;
  v_link_count int;
  v_primary_count int;
begin
  ctx := jsonb_build_object(
    'grove_id', p_frag.grove_id,
    'fragment_id', p_frag.id
  );

  if public.fn_l10n_blank(p_frag.teaser) then
    failures := failures || jsonb_build_array(public.fn_check_issue(
      'NO_TEASER', 'error', 'teaser required', 'fragment', p_frag.id, ctx));
  end if;

  if p_frag.visibility = 'physical' and p_frag.marker_code is null then
    failures := failures || jsonb_build_array(public.fn_check_issue(
      'PHYSICAL_NO_CODE', 'error', 'physical needs marker_code',
      'fragment', p_frag.id, ctx));
  end if;

  for grp in
    select g.id as group_id from public.fragment_prereq_groups g where g.fragment_id = p_frag.id
  loop
    select not exists (
      select 1 from public.fragment_prereq_members m where m.group_id = grp.group_id
    ) into empty_group;
    if empty_group then
      failures := failures || jsonb_build_array(public.fn_check_issue(
        'EMPTY_PREREQ_GROUP', 'error', 'empty prereq group',
        'fragment', p_frag.id, ctx));
    end if;
  end loop;

  select count(*), string_agg(c.name, ', ' order by c.name)
    into v_carded_count, v_carded_names
    from public.fragment_characters fc
    join public.characters c on c.id = fc.character_id
   where fc.fragment_id = p_frag.id
     and coalesce(c.has_card, false);

  if coalesce(v_carded_count, 0) > 3 then
    v_frag_title := nullif(trim(coalesce(p_frag.title->>'en', '')), '');
    failures := failures || jsonb_build_array(public.fn_check_issue(
      'TOO_MANY_CARD_CHARACTERS',
      'warning',
      format(
        'This story has more than three characters with Chronicles cards. Only three show in its map bubble. Fragment: %s. Characters: %s.',
        coalesce(v_frag_title, p_frag.id::text),
        coalesce(v_carded_names, '')
      ),
      'fragment',
      p_frag.id,
      ctx
    ));
  end if;

  -- ADR 0015
  select count(*) into v_link_count
    from public.fragment_characters fc
   where fc.fragment_id = p_frag.id;

  select count(*) into v_primary_count
    from public.fragment_characters fc
   where fc.fragment_id = p_frag.id
     and fc.is_primary;

  if coalesce(v_link_count, 0) = 0 then
    failures := failures || jsonb_build_array(public.fn_check_issue(
      'NO_FRAGMENT_CHARACTERS',
      'warning',
      'This story has no characters, so its history has nowhere to live.',
      'fragment',
      p_frag.id,
      ctx
    ));
  elsif coalesce(v_primary_count, 0) = 0 then
    failures := failures || jsonb_build_array(public.fn_check_issue(
      'NO_PRIMARY_CHARACTER',
      'warning',
      'This story has characters but none marked primary, so history has no card home.',
      'fragment',
      p_frag.id,
      ctx
    ));
  end if;

  return failures;
end;
$$;

revoke all on function public.fn_check_fragment_local(public.fragments)
  from public, anon, authenticated;
grant execute on function public.fn_check_fragment_local(public.fragments)
  to service_role;

comment on function public.fn_check_fragment_local(public.fragments) is
  'Fragment-local publish checklist; ADR 0015 primary/character warnings + TOO_MANY_CARD_CHARACTERS.';

-- ---------------------------------------------------------------------------
-- HISTORY_REVISION_DROPPED — compare previous vs proposed Contingency epochs
-- Pack builder passes prior live pack epochs; proposed = all earlier Contingencies.
-- ---------------------------------------------------------------------------
create or replace function public.fn_check_history_revision_dropped(
  p_fragment_id uuid,
  p_previous_contingency_nos int[],
  p_proposed_contingency_nos int[]
)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  failures jsonb := '[]'::jsonb;
  ctx jsonb;
  v_prev int;
  v_grove uuid;
begin
  select grove_id into v_grove from public.fragments where id = p_fragment_id;
  ctx := jsonb_build_object(
    'grove_id', v_grove,
    'fragment_id', p_fragment_id
  );

  if p_previous_contingency_nos is null then
    return failures;
  end if;

  foreach v_prev in array p_previous_contingency_nos
  loop
    if p_proposed_contingency_nos is null
       or not (v_prev = any (p_proposed_contingency_nos)) then
      failures := failures || jsonb_build_array(public.fn_check_issue(
        'HISTORY_REVISION_DROPPED',
        'warning',
        format(
          'Earlier Contingency revision %s would leave the pack; phones will drop that history row on sync.',
          v_prev
        ),
        'fragment',
        p_fragment_id,
        ctx || jsonb_build_object('contingency_revision_no', v_prev)
      ));
    end if;
  end loop;

  return failures;
end;
$$;

revoke all on function public.fn_check_history_revision_dropped(uuid, int[], int[])
  from public, anon;
grant execute on function public.fn_check_history_revision_dropped(uuid, int[], int[])
  to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Snapshot projection: add isPrimary on fragment character links
-- (full body from 20261202180000 with isPrimary)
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
            'introduces', fc.introduces,
            'isPrimary', fc.is_primary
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
      'cardRole', c.card_role,
      'cardQuote', c.card_quote,
      'cardQuoteFragmentId', c.card_quote_fragment_id,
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
