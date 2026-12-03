-- ADR 0011: Chronicles card fields, publish checks, snapshot projection.
-- Length rule (ADR 0011 Consequences / DATA_MODEL): limits count Unicode code
-- points; Postgres char_length and JS [...s].length agree. Literals match
-- packages/shared chronicles/limits.ts:
--   CARD_DESCRIPTION_MAX = 140, CARD_ROLE_MAX = 28, FIELD_NOTE_MAX = 50.

alter table public.characters
  add column if not exists card_role jsonb not null default '{}'::jsonb,
  add column if not exists card_quote jsonb not null default '{}'::jsonb,
  add column if not exists card_quote_fragment_id uuid
    references public.fragments(id) on delete set null;

comment on column public.characters.card_role is
  'ADR 0011 type-line role (L10n); <= 28 code points (CARD_ROLE_MAX; see ADR 0011 Consequences / DATA_MODEL length rule).';
comment on column public.characters.card_quote is
  'ADR 0011 field note (L10n); <= 50 code points (FIELD_NOTE_MAX; see ADR 0011 Consequences / DATA_MODEL length rule).';
comment on column public.characters.card_quote_fragment_id is
  'Fragment the field note is taken from; must feature this character.';

drop function if exists public.fn_check_character_local(public.characters);
drop function if exists public.fn_check_character_local(public.characters, uuid);

create function public.fn_check_character_local(
  p_char public.characters,
  p_release_id uuid default null
)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  failures jsonb := '[]'::jsonb;
  ctx jsonb;
  v_lang text;
  v_text text;
  v_highlight record;
  v_highlight_count int;
  v_leitmotif_kind text;
  v_release uuid;
  v_quote_blank boolean;
  v_frag_set boolean;
begin
  ctx := jsonb_build_object('character_id', p_char.id);
  -- Sentinel UUID: with no release, only published snapshots count.
  v_release := coalesce(p_release_id, '00000000-0000-0000-0000-000000000000'::uuid);

  if p_char.portrait_image_id is null then
    failures := failures || jsonb_build_array(public.fn_check_issue(
      'NO_PORTRAIT', 'error', 'portrait required',
      'character', p_char.id, ctx));
  end if;

  if p_char.home_grove_id is null then
    failures := failures || jsonb_build_array(public.fn_check_issue(
      'NO_HOME_GROVE', 'error', 'home grove required',
      'character', p_char.id, ctx));
  end if;

  if coalesce(p_char.has_card, false) then
    if public.fn_l10n_blank(p_char.public_intro) then
      failures := failures || jsonb_build_array(public.fn_check_issue(
        'NO_CARD_DESCRIPTION', 'error', 'card description required',
        'character', p_char.id, ctx));
    else
      for v_lang, v_text in
        select key, value
          from jsonb_each_text(p_char.public_intro)
      loop
        -- CARD_DESCRIPTION_MAX = 140 (limits.ts; length rule: ADR 0011 / DATA_MODEL)
        if char_length(v_text) > 140 then
          failures := failures || jsonb_build_array(public.fn_check_issue(
            'CARD_DESCRIPTION_LONG', 'error',
            format('card description exceeds 140 characters (%s)', v_lang),
            'character', p_char.id, ctx));
          exit;
        end if;
      end loop;
    end if;

    if public.fn_l10n_blank(p_char.card_role) then
      failures := failures || jsonb_build_array(public.fn_check_issue(
        'NO_CARD_ROLE', 'warning', 'card role missing',
        'character', p_char.id, ctx));
    else
      for v_lang, v_text in
        select key, value
          from jsonb_each_text(p_char.card_role)
      loop
        -- CARD_ROLE_MAX = 28 (packages/shared chronicles/limits.ts)
        if char_length(v_text) > 28 then
          failures := failures || jsonb_build_array(public.fn_check_issue(
            'CARD_ROLE_LONG', 'error',
            format('card role exceeds 28 characters (%s)', v_lang),
            'character', p_char.id, ctx));
          exit;
        end if;
      end loop;
    end if;

    v_quote_blank := public.fn_l10n_blank(p_char.card_quote);
    v_frag_set := p_char.card_quote_fragment_id is not null;

    -- XOR: quote and fragment id must both be set or both empty
    if (v_quote_blank and v_frag_set) or ((not v_quote_blank) and (not v_frag_set)) then
      failures := failures || jsonb_build_array(public.fn_check_issue(
        'FIELD_NOTE_INCOMPLETE', 'error',
        'field note quote and fragment must both be set or both empty',
        'character', p_char.id, ctx));
    end if;

    if not v_quote_blank then
      for v_lang, v_text in
        select key, value
          from jsonb_each_text(p_char.card_quote)
      loop
        -- FIELD_NOTE_MAX = 50 (packages/shared chronicles/limits.ts)
        if char_length(v_text) > 50 then
          failures := failures || jsonb_build_array(public.fn_check_issue(
            'FIELD_NOTE_LONG', 'error',
            format('field note exceeds 50 characters (%s)', v_lang),
            'character', p_char.id, ctx));
          exit;
        end if;
      end loop;
    end if;

    if v_frag_set then
      -- published, non-retired, featuring (same definition as pack ties)
      if not exists (
        select 1
          from public.fragment_characters fc
          join public.fragments f on f.id = fc.fragment_id
         where fc.character_id = p_char.id
           and fc.fragment_id = p_char.card_quote_fragment_id
           and f.status <> 'retired'
           and public.fn_entity_in_release_or_published(
                 v_release, 'fragment', f.id, array['published']
               )
      ) then
        failures := failures || jsonb_build_array(public.fn_check_issue(
          'FIELD_NOTE_NOT_FEATURED', 'error',
          'field note fragment must be a published featuring fragment',
          'character', p_char.id, ctx));
      end if;
    end if;

    -- Meetable: introducing fragment is published (non-retired) OR in this release.
    if not exists (
      select 1
        from public.fragment_characters fc
        join public.fragments f on f.id = fc.fragment_id
       where fc.character_id = p_char.id
         and fc.introduces
         and f.status <> 'retired'
         and public.fn_entity_in_release_or_published(
               v_release, 'fragment', f.id, array['published']
             )
    ) then
      failures := failures || jsonb_build_array(public.fn_check_issue(
        'NOT_MEETABLE', 'warning',
        'no published introducing fragment (or one in this release)',
        'character', p_char.id, ctx));
    end if;

    if p_char.leitmotif_asset_id is null then
      failures := failures || jsonb_build_array(public.fn_check_issue(
        'NO_LEITMOTIF', 'warning', 'leitmotif missing',
        'character', p_char.id, ctx));
    else
      select a.kind into v_leitmotif_kind
        from public.audio_assets a
       where a.id = p_char.leitmotif_asset_id;
      if v_leitmotif_kind is distinct from 'music_moment' then
        failures := failures || jsonb_build_array(public.fn_check_issue(
          'LEITMOTIF_WRONG_KIND', 'error',
          'leitmotif must be music_moment',
          'character', p_char.id, ctx));
      end if;
    end if;

    select count(*) into v_highlight_count
      from public.character_highlights h
     where h.character_id = p_char.id;

    if v_highlight_count < 3 then
      failures := failures || jsonb_build_array(public.fn_check_issue(
        'FEW_HIGHLIGHTS', 'warning', 'fewer than three highlights',
        'character', p_char.id, ctx));
    end if;

    for v_highlight in
      select h.slot, h.fragment_id, h.title
        from public.character_highlights h
       where h.character_id = p_char.id
       order by h.slot
    loop
      if public.fn_l10n_blank(v_highlight.title) then
        failures := failures || jsonb_build_array(public.fn_check_issue(
          'NO_HIGHLIGHT_TITLE', 'error',
          format('highlight slot %s needs a title', v_highlight.slot),
          'character', p_char.id, ctx));
      end if;
      if not exists (
        select 1
          from public.fragment_characters fc
         where fc.character_id = p_char.id
           and fc.fragment_id = v_highlight.fragment_id
      ) then
        failures := failures || jsonb_build_array(public.fn_check_issue(
          'HIGHLIGHT_NOT_FEATURED', 'error',
          format('highlight slot %s fragment is not featured on this character',
                 v_highlight.slot),
          'character', p_char.id, ctx));
      end if;
    end loop;
  end if;

  return failures;
end;
$$;

revoke all on function public.fn_check_character_local(public.characters, uuid)
  from public, anon, authenticated;
grant execute on function public.fn_check_character_local(public.characters, uuid)
  to service_role;

-- Snapshot projection: character card fields (ADR 0011)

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
