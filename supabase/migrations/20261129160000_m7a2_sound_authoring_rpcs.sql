-- M7-A2: atomic RPCs for sound authoring (duplicate + multi-row replaces).
-- security invoker; RLS enforces sound/editor/admin write.

-- ---------------------------------------------------------------------------
-- Duplicate ambience profile (+ layers + layer assets)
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
  v_new_id uuid;
  v_src public.ambience_profiles%rowtype;
  v_layer public.ambience_layers%rowtype;
  v_new_layer_id uuid;
begin
  if p_source_id is null then
    raise exception 'source profile required' using errcode = '22023';
  end if;
  if p_new_slug is null or length(trim(p_new_slug)) = 0 then
    raise exception 'slug required' using errcode = '22023';
  end if;
  if p_new_name is null or length(trim(p_new_name)) = 0 then
    raise exception 'name required' using errcode = '22023';
  end if;

  select * into v_src
    from public.ambience_profiles
   where id = p_source_id;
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
      pitch_cents_min, pitch_cents_max,
      mean_interval_s, min_interval_s, max_concurrent, no_repeat_last,
      crossfade_ms, months, speaker_safe, wildlife_call, nesting_mute_months,
      time_window
    ) values (
      v_new_id, v_layer.name, v_layer.kind,
      v_layer.gain_db_min, v_layer.gain_db_max, v_layer.pan_min, v_layer.pan_max,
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

revoke all on function public.fn_duplicate_ambience_profile(uuid, text, text)
  from public, anon;
grant execute on function public.fn_duplicate_ambience_profile(uuid, text, text)
  to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Duplicate ambience layer (+ assets) into the same profile
-- ---------------------------------------------------------------------------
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
    pitch_cents_min, pitch_cents_max,
    mean_interval_s, min_interval_s, max_concurrent, no_repeat_last,
    crossfade_ms, months, speaker_safe, wildlife_call, nesting_mute_months,
    time_window
  ) values (
    v_src.profile_id,
    v_src.name || ' (copy)',
    v_src.kind,
    v_src.gain_db_min, v_src.gain_db_max, v_src.pan_min, v_src.pan_max,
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

revoke all on function public.fn_duplicate_ambience_layer(uuid)
  from public, anon;
grant execute on function public.fn_duplicate_ambience_layer(uuid)
  to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Duplicate music cue (+ stems)
-- ---------------------------------------------------------------------------
create or replace function public.fn_duplicate_music_cue(
  p_source_id uuid,
  p_new_name text
)
returns uuid
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  v_src public.music_cues%rowtype;
  v_new_id uuid;
begin
  if p_source_id is null then
    raise exception 'source cue required' using errcode = '22023';
  end if;
  if p_new_name is null or length(trim(p_new_name)) = 0 then
    raise exception 'name required' using errcode = '22023';
  end if;

  select * into v_src
    from public.music_cues
   where id = p_source_id;
  if not found then
    raise exception 'source cue not found' using errcode = 'P0002';
  end if;

  insert into public.music_cues (
    name, music_zone_id, grove_id, time_window, priority, conditions,
    min_dwell_s, crossfade_ms, status,
    resolve_root_asset_id, resolve_branch_asset_id, resolve_leaf_asset_id
  ) values (
    trim(p_new_name),
    v_src.music_zone_id,
    v_src.grove_id,
    v_src.time_window,
    v_src.priority,
    v_src.conditions,
    v_src.min_dwell_s,
    v_src.crossfade_ms,
    'draft',
    v_src.resolve_root_asset_id,
    v_src.resolve_branch_asset_id,
    v_src.resolve_leaf_asset_id
  )
  returning id into v_new_id;

  insert into public.music_cue_stems (
    cue_id, asset_id, role, gain_db, state_gains
  )
  select v_new_id, asset_id, role, gain_db, state_gains
    from public.music_cue_stems
   where cue_id = p_source_id;

  return v_new_id;
end;
$$;

revoke all on function public.fn_duplicate_music_cue(uuid, text)
  from public, anon;
grant execute on function public.fn_duplicate_music_cue(uuid, text)
  to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Atomic layer asset replace
-- ---------------------------------------------------------------------------
create or replace function public.fn_set_layer_assets(
  p_layer_id uuid,
  p_assets jsonb
)
returns void
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  v_row jsonb;
  v_asset_id uuid;
  v_weight numeric;
begin
  if p_layer_id is null then
    raise exception 'layer_id required' using errcode = '22023';
  end if;
  if p_assets is null or jsonb_typeof(p_assets) <> 'array' then
    raise exception 'p_assets must be a jsonb array' using errcode = '22023';
  end if;

  if not exists (select 1 from public.ambience_layers where id = p_layer_id) then
    raise exception 'layer not found' using errcode = 'P0002';
  end if;

  for v_row in select value from jsonb_array_elements(p_assets)
  loop
    if jsonb_typeof(v_row) <> 'object' then
      raise exception 'each asset row must be an object' using errcode = '22023';
    end if;
    begin
      v_asset_id := (v_row->>'asset_id')::uuid;
      v_weight := (v_row->>'weight')::numeric;
    exception when others then
      raise exception 'invalid asset row shape' using errcode = '22023';
    end;
    if v_asset_id is null or v_weight is null or v_weight < 0 then
      raise exception 'invalid asset row shape' using errcode = '22023';
    end if;
  end loop;

  delete from public.ambience_layer_assets where layer_id = p_layer_id;

  for v_row in select value from jsonb_array_elements(p_assets)
  loop
    insert into public.ambience_layer_assets (layer_id, asset_id, weight)
    values (
      p_layer_id,
      (v_row->>'asset_id')::uuid,
      (v_row->>'weight')::numeric
    );
  end loop;
end;
$$;

revoke all on function public.fn_set_layer_assets(uuid, jsonb)
  from public, anon;
grant execute on function public.fn_set_layer_assets(uuid, jsonb)
  to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Atomic music cue stem replace
-- ---------------------------------------------------------------------------
create or replace function public.fn_set_music_cue_stems(
  p_cue_id uuid,
  p_stems jsonb
)
returns void
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  v_row jsonb;
  v_asset_id uuid;
  v_role text;
  v_gain numeric;
  v_state jsonb;
  v_count int;
begin
  if p_cue_id is null then
    raise exception 'cue_id required' using errcode = '22023';
  end if;
  if p_stems is null or jsonb_typeof(p_stems) <> 'array' then
    raise exception 'p_stems must be a jsonb array' using errcode = '22023';
  end if;

  if not exists (select 1 from public.music_cues where id = p_cue_id) then
    raise exception 'cue not found' using errcode = 'P0002';
  end if;

  v_count := jsonb_array_length(p_stems);
  if v_count > 4 then
    raise exception 'at most 4 stems per cue' using errcode = '22023';
  end if;

  for v_row in select value from jsonb_array_elements(p_stems)
  loop
    if jsonb_typeof(v_row) <> 'object' then
      raise exception 'each stem must be an object' using errcode = '22023';
    end if;
    begin
      v_asset_id := (v_row->>'asset_id')::uuid;
      v_role := coalesce(nullif(trim(v_row->>'role'), ''), 'stem');
      v_gain := coalesce((v_row->>'gain_db')::numeric, 0);
      v_state := coalesce(v_row->'state_gains', '[]'::jsonb);
    exception when others then
      raise exception 'invalid stem shape' using errcode = '22023';
    end;
    if v_asset_id is null or jsonb_typeof(v_state) <> 'array' then
      raise exception 'invalid stem shape' using errcode = '22023';
    end if;
  end loop;

  delete from public.music_cue_stems where cue_id = p_cue_id;

  for v_row in select value from jsonb_array_elements(p_stems)
  loop
    insert into public.music_cue_stems (
      cue_id, asset_id, role, gain_db, state_gains
    ) values (
      p_cue_id,
      (v_row->>'asset_id')::uuid,
      coalesce(nullif(trim(v_row->>'role'), ''), 'stem'),
      coalesce((v_row->>'gain_db')::numeric, 0),
      coalesce(v_row->'state_gains', '[]'::jsonb)
    );
  end loop;
end;
$$;

revoke all on function public.fn_set_music_cue_stems(uuid, jsonb)
  from public, anon;
grant execute on function public.fn_set_music_cue_stems(uuid, jsonb)
  to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Atomic landcover class → profile mapping
-- ---------------------------------------------------------------------------
create or replace function public.fn_set_landcover_class_profiles(
  p_mappings jsonb
)
returns void
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  v_row jsonb;
  v_code smallint;
  v_profile_id uuid;
begin
  if p_mappings is null or jsonb_typeof(p_mappings) <> 'array' then
    raise exception 'p_mappings must be a jsonb array' using errcode = '22023';
  end if;

  for v_row in select value from jsonb_array_elements(p_mappings)
  loop
    if jsonb_typeof(v_row) <> 'object' then
      raise exception 'each mapping must be an object' using errcode = '22023';
    end if;
    begin
      v_code := (v_row->>'code')::smallint;
      if v_row->>'profile_id' is null or trim(v_row->>'profile_id') = '' then
        v_profile_id := null;
      else
        v_profile_id := (v_row->>'profile_id')::uuid;
      end if;
    exception when others then
      raise exception 'invalid mapping shape' using errcode = '22023';
    end;
    if v_code is null then
      raise exception 'invalid mapping shape' using errcode = '22023';
    end if;
    if v_profile_id is not null
       and not exists (
         select 1 from public.ambience_profiles where id = v_profile_id
       ) then
      raise exception 'profile not found for code %', v_code using errcode = 'P0002';
    end if;
    if not exists (
      select 1 from public.landcover_classes where code = v_code
    ) then
      raise exception 'landcover class % not found', v_code using errcode = 'P0002';
    end if;
  end loop;

  for v_row in select value from jsonb_array_elements(p_mappings)
  loop
    if v_row->>'profile_id' is null or trim(v_row->>'profile_id') = '' then
      v_profile_id := null;
    else
      v_profile_id := (v_row->>'profile_id')::uuid;
    end if;
    update public.landcover_classes
       set profile_id = v_profile_id
     where code = (v_row->>'code')::smallint;
  end loop;
end;
$$;

revoke all on function public.fn_set_landcover_class_profiles(jsonb)
  from public, anon;
grant execute on function public.fn_set_landcover_class_profiles(jsonb)
  to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Create ambience / music zone with boundary in one call
-- ---------------------------------------------------------------------------
create or replace function public.fn_admin_create_zone(
  p_kind text,
  p_region_id uuid,
  p_name text,
  p_boundary_geojson text,
  p_profile_id uuid default null,
  p_priority int default 100,
  p_edge_fade_m int default 40
)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_geog extensions.geography(Polygon, 4326);
  v_id uuid;
begin
  if not public.has_role(array['sound','editor','admin']::public.staff_role[]) then
    raise exception 'sound, editor or admin required' using errcode = '42501';
  end if;

  if p_region_id is null then
    raise exception 'region required' using errcode = '22023';
  end if;
  if p_name is null or length(trim(p_name)) = 0 then
    raise exception 'name required' using errcode = '22023';
  end if;
  if p_boundary_geojson is null or length(trim(p_boundary_geojson)) = 0 then
    raise exception 'boundary geojson required' using errcode = '22023';
  end if;

  v_geog := extensions.ST_GeomFromGeoJSON(p_boundary_geojson)::extensions.geography;

  if p_kind = 'ambience' then
    if p_profile_id is null then
      raise exception 'profile required for ambience zone' using errcode = '22023';
    end if;
    insert into public.ambience_zones (
      region_id, name, boundary, profile_id, priority, edge_fade_m, status
    ) values (
      p_region_id, trim(p_name), v_geog, p_profile_id,
      coalesce(p_priority, 100), coalesce(p_edge_fade_m, 40), 'draft'
    )
    returning id into v_id;
  elsif p_kind = 'music' then
    insert into public.music_zones (
      region_id, name, boundary, priority, edge_fade_m, status
    ) values (
      p_region_id, trim(p_name), v_geog,
      coalesce(p_priority, 100), coalesce(p_edge_fade_m, 60), 'draft'
    )
    returning id into v_id;
  else
    raise exception 'unknown zone kind %', p_kind using errcode = '22023';
  end if;

  return v_id;
end;
$$;

revoke all on function public.fn_admin_create_zone(text, uuid, text, text, uuid, int, int)
  from public, anon;
grant execute on function public.fn_admin_create_zone(text, uuid, text, text, uuid, int, int)
  to authenticated, service_role;
