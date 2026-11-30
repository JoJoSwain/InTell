-- M8-A: character checklist codes, LEITMOTIF_WRONG_KIND, region rebuild triggers (C2).

-- ---------------------------------------------------------------------------
-- fn_check_character_local — Chronicles card / highlights / leitmotif
-- ---------------------------------------------------------------------------
create or replace function public.fn_check_character_local(p_char public.characters)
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
begin
  ctx := jsonb_build_object('character_id', p_char.id);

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
        if char_length(v_text) > 240 then
          failures := failures || jsonb_build_array(public.fn_check_issue(
            'CARD_DESCRIPTION_LONG', 'error',
            format('card description exceeds 240 characters (%s)', v_lang),
            'character', p_char.id, ctx));
          exit;
        end if;
      end loop;
    end if;

    if not exists (
      select 1
        from public.fragment_characters fc
        join public.fragments f on f.id = fc.fragment_id
       where fc.character_id = p_char.id
         and fc.introduces
         and f.status not in ('retired', 'unpublished')
    ) then
      failures := failures || jsonb_build_array(public.fn_check_issue(
        'NOT_MEETABLE', 'warning',
        'no published or forthcoming introducing fragment',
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

revoke all on function public.fn_check_character_local(public.characters)
  from public, anon, authenticated;
grant execute on function public.fn_check_character_local(public.characters)
  to service_role;

-- ---------------------------------------------------------------------------
-- fn_publish_commit — C2 region rebuild for characters / intro / highlights
-- (body based on A2 linked-grove rebuild; only region_ids collection changed)
-- ---------------------------------------------------------------------------
create or replace function public.fn_publish_commit(p_release_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  checked jsonb;
  item record;
  proj jsonb;
  grove_ids uuid[] := '{}';
  region_ids uuid[] := '{}';
  frag_id uuid;
  dep_grove uuid;
  g uuid;
  r uuid;
  linked_groves uuid[];
begin
  perform public.fn_require_editor_or_service();

  checked := public.fn_publish_check(p_release_id);
  if not (checked->>'ok')::boolean then
    return checked;
  end if;

  linked_groves := public.fn_release_linked_groves(p_release_id);

  for item in select * from public.release_items where release_id = p_release_id
  loop
    if item.entity = 'revision' then
      update public.fragment_revisions
         set status = 'published', release_id = p_release_id, updated_at = now()
       where id = item.entity_id;
      select fragment_id into frag_id from public.fragment_revisions where id = item.entity_id;
      select grove_id into dep_grove from public.fragments where id = frag_id;
      grove_ids := array_append(grove_ids, dep_grove);
    else
      proj := public.fn_snapshot_projection(item.entity, item.entity_id);
      if item.entity = 'grove' then
        update public.groves set status = 'published', published_at = coalesce(published_at, now()) where id = item.entity_id;
        grove_ids := array_append(grove_ids, item.entity_id);
        select region_id into r from public.groves where id = item.entity_id;
        region_ids := array_append(region_ids, r);
        proj := jsonb_set(proj, '{status}', '"published"');
      elsif item.entity = 'fragment' then
        update public.fragments set status = 'published' where id = item.entity_id and status <> 'retired';
        select grove_id into dep_grove from public.fragments where id = item.entity_id;
        grove_ids := array_append(grove_ids, dep_grove);
        proj := public.fn_snapshot_projection(item.entity, item.entity_id);
        -- C2: introducing a carded character, or a highlight fragment → region rebuild
        if exists (
              select 1
                from public.fragment_characters fc
                join public.characters c on c.id = fc.character_id
               where fc.fragment_id = item.entity_id
                 and fc.introduces
                 and c.has_card
            )
            or exists (
              select 1
                from public.character_highlights ch
               where ch.fragment_id = item.entity_id
            )
        then
          select region_id into r from public.groves where id = dep_grove;
          if r is not null then region_ids := array_append(region_ids, r); end if;
        end if;
      elsif item.entity = 'character' then
        update public.characters set status = 'published' where id = item.entity_id;
        proj := public.fn_snapshot_projection(item.entity, item.entity_id);
        select g.region_id into r
          from public.characters c
          join public.groves g on g.id = c.home_grove_id
         where c.id = item.entity_id;
        if r is not null then region_ids := array_append(region_ids, r); end if;
      elsif item.entity = 'ambience_zone' then
        update public.ambience_zones set status = 'published' where id = item.entity_id;
        proj := public.fn_snapshot_projection(item.entity, item.entity_id);
        select p.region_id into r
          from public.ambience_zones z
          join public.ambience_profiles p on p.id = z.profile_id
         where z.id = item.entity_id;
        if r is not null then region_ids := array_append(region_ids, r); end if;
      elsif item.entity = 'music_zone' then
        update public.music_zones set status = 'published' where id = item.entity_id;
        proj := public.fn_snapshot_projection(item.entity, item.entity_id);
        select region_id into r from public.music_zones where id = item.entity_id;
        if r is not null then region_ids := array_append(region_ids, r); end if;
      elsif item.entity = 'music_cue' then
        update public.music_cues set status = 'published' where id = item.entity_id;
        proj := public.fn_snapshot_projection(item.entity, item.entity_id);
        select coalesce(mz.region_id, gr.region_id) into r
          from public.music_cues c
          left join public.music_zones mz on mz.id = c.music_zone_id
          left join public.groves gr on gr.id = c.grove_id
         where c.id = item.entity_id;
        if r is not null then region_ids := array_append(region_ids, r); end if;
        select c.grove_id into dep_grove from public.music_cues c where c.id = item.entity_id;
        if dep_grove is not null then grove_ids := array_append(grove_ids, dep_grove); end if;
      elsif item.entity = 'ui_cue' then
        update public.ui_cues set status = 'published' where id = item.entity_id;
        proj := public.fn_snapshot_projection(item.entity, item.entity_id);
        select region_id into r from public.ui_cues where id = item.entity_id;
        if r is not null then region_ids := array_append(region_ids, r); end if;
      elsif item.entity = 'ambience_profile' then
        proj := public.fn_snapshot_projection(item.entity, item.entity_id);
        select region_id into r from public.ambience_profiles where id = item.entity_id;
        if r is not null then region_ids := array_append(region_ids, r); end if;
      elsif item.entity = 'image' then
        proj := public.fn_snapshot_projection(item.entity, item.entity_id);
      end if;

      insert into public.published_snapshots (entity, entity_id, release_id, data, published_at)
      values (item.entity, item.entity_id, p_release_id, proj, now())
      on conflict (entity, entity_id) do update
        set release_id = excluded.release_id,
            data = excluded.data,
            published_at = excluded.published_at;
    end if;
  end loop;

  update public.entry_links el
     set stage = 'grown'
   where el.revision_id in (
     select ri.entity_id from public.release_items ri
     where ri.release_id = p_release_id and ri.entity = 'revision'
   );

  update public.releases
     set status = 'publishing', updated_at = now()
   where id = p_release_id;

  insert into public.audit_log (actor, action, entity, entity_id, detail)
  values (auth.uid(), 'publish_commit', 'release', p_release_id, checked);

  if linked_groves is not null then
    foreach dep_grove in array linked_groves loop
      grove_ids := array_append(grove_ids, dep_grove);
    end loop;
  end if;

  select coalesce(array_agg(distinct x), '{}') into grove_ids from unnest(grove_ids) x;
  select coalesce(array_agg(distinct x), '{}') into region_ids from unnest(region_ids) x;

  foreach g in array grove_ids loop
    if g is null then continue; end if;
    insert into public.jobs (kind, payload)
    values ('rebuild_pack', jsonb_build_object('grove_id', g, 'release_id', p_release_id));
  end loop;

  foreach r in array region_ids loop
    if r is null then continue; end if;
    insert into public.jobs (kind, payload)
    values ('rebuild_pack', jsonb_build_object('region_id', r, 'release_id', p_release_id));
  end loop;

  return jsonb_build_object('ok', true, 'committed', true, 'release_id', p_release_id);
end;
$$;

revoke all on function public.fn_publish_commit(uuid) from public, anon;
grant execute on function public.fn_publish_commit(uuid) to authenticated, service_role;
