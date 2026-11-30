-- M8-A checkpoint: Chronicles columns, character_highlights, drop card_line,
-- RPCs, and snapshot projection (pack builders / checklist / admin UI later).

-- ---------------------------------------------------------------------------
-- characters: has_card, leitmotif
-- ---------------------------------------------------------------------------
alter table public.characters
  add column if not exists has_card boolean not null default false;

alter table public.characters
  add column if not exists leitmotif_asset_id uuid references public.audio_assets(id);

alter table public.characters
  add column if not exists leitmotif_description jsonb not null default '{}'::jsonb;

-- ---------------------------------------------------------------------------
-- character_highlights
-- ---------------------------------------------------------------------------
create table if not exists public.character_highlights (
  character_id uuid not null references public.characters(id) on delete cascade,
  slot smallint not null check (slot between 1 and 3),
  fragment_id uuid not null references public.fragments(id) on delete cascade,
  title jsonb not null default '{}'::jsonb,
  primary key (character_id, slot),
  unique (character_id, fragment_id)
);

alter table public.character_highlights enable row level security;

drop policy if exists character_highlights_staff_select on public.character_highlights;
create policy character_highlights_staff_select on public.character_highlights
  for select to authenticated
  using (public.has_role(array['viewer','moderator','writer','sound','editor','admin']::public.staff_role[]));

drop policy if exists character_highlights_writer_write on public.character_highlights;
create policy character_highlights_writer_write on public.character_highlights
  for all to authenticated
  using (public.has_role(array['writer','editor','admin']::public.staff_role[]))
  with check (public.has_role(array['writer','editor','admin']::public.staff_role[]));

grant select, insert, update, delete on public.character_highlights to service_role;
grant select, insert, update, delete on public.character_highlights to authenticated;

-- ---------------------------------------------------------------------------
-- Drop fragment_characters.card_line
-- ---------------------------------------------------------------------------
alter table public.fragment_characters
  drop column if exists card_line;

-- ---------------------------------------------------------------------------
-- fn_set_fragment_characters — no card_line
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
    exception when others then
      raise exception 'invalid character link shape' using errcode = '22023';
    end;
    if v_character_id is null
       or v_prominence is null
       or v_introduces is null then
      raise exception 'invalid character link shape' using errcode = '22023';
    end if;
  end loop;

  delete from public.fragment_characters
   where fragment_id = p_fragment_id;

  for v_link in select value from jsonb_array_elements(p_links)
  loop
    insert into public.fragment_characters (
      fragment_id, character_id, prominence, introduces
    ) values (
      p_fragment_id,
      (v_link->>'character_id')::uuid,
      (v_link->>'prominence')::public.character_prominence,
      (v_link->>'introduces')::boolean
    );
  end loop;
end;
$$;

revoke all on function public.fn_set_fragment_characters(uuid, jsonb) from public, anon;
grant execute on function public.fn_set_fragment_characters(uuid, jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- fn_set_character_highlights — atomic replace (H3 style)
-- ---------------------------------------------------------------------------
create or replace function public.fn_set_character_highlights(
  p_character_id uuid,
  p_highlights jsonb
)
returns void
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  v_row jsonb;
  v_slot smallint;
  v_fragment_id uuid;
  v_title jsonb;
  v_seen_slots smallint[] := '{}';
begin
  if p_character_id is null then
    raise exception 'character_id required' using errcode = '22023';
  end if;

  if p_highlights is null or jsonb_typeof(p_highlights) <> 'array' then
    raise exception 'p_highlights must be a jsonb array' using errcode = '22023';
  end if;

  if not exists (select 1 from public.characters where id = p_character_id) then
    raise exception 'character not found' using errcode = 'P0002';
  end if;

  for v_row in select value from jsonb_array_elements(p_highlights)
  loop
    if jsonb_typeof(v_row) <> 'object' then
      raise exception 'each highlight must be an object' using errcode = '22023';
    end if;
    begin
      v_slot := (v_row->>'slot')::smallint;
      v_fragment_id := (v_row->>'fragment_id')::uuid;
      v_title := v_row->'title';
    exception when others then
      raise exception 'invalid highlight shape' using errcode = '22023';
    end;
    if v_slot is null or v_slot < 1 or v_slot > 3
       or v_fragment_id is null
       or v_title is null
       or jsonb_typeof(v_title) <> 'object' then
      raise exception 'invalid highlight shape' using errcode = '22023';
    end if;
    if v_slot = any (v_seen_slots) then
      raise exception 'duplicate highlight slot' using errcode = '22023';
    end if;
    v_seen_slots := array_append(v_seen_slots, v_slot);
    if not exists (select 1 from public.fragments where id = v_fragment_id) then
      raise exception 'fragment not found' using errcode = 'P0002';
    end if;
  end loop;

  delete from public.character_highlights
   where character_id = p_character_id;

  -- RLS writability: if rows remain visible, caller could not delete them.
  if exists (
    select 1
      from public.character_highlights
     where character_id = p_character_id
  ) then
    raise exception 'highlights not writable' using errcode = '42501';
  end if;

  for v_row in select value from jsonb_array_elements(p_highlights)
  loop
    insert into public.character_highlights (
      character_id, slot, fragment_id, title
    ) values (
      p_character_id,
      (v_row->>'slot')::smallint,
      (v_row->>'fragment_id')::uuid,
      v_row->'title'
    );
  end loop;
end;
$$;

revoke all on function public.fn_set_character_highlights(uuid, jsonb)
  from public, anon;
grant execute on function public.fn_set_character_highlights(uuid, jsonb)
  to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- fn_snapshot_projection — fragment links drop cardLine; character gains M8 fields
-- (body based on A5; only character/fragment character sections changed)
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
