-- M8-A: NOT_MEETABLE matches buildRegionPack meetable rule.

drop function if exists public.fn_check_character_local(public.characters);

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
        if char_length(v_text) > 240 then
          failures := failures || jsonb_build_array(public.fn_check_issue(
            'CARD_DESCRIPTION_LONG', 'error',
            format('card description exceeds 240 characters (%s)', v_lang),
            'character', p_char.id, ctx));
          exit;
        end if;
      end loop;
    end if;

    -- Meetable: introducing fragment is published (non-retired) OR in this release.
    -- Draft / in_review / approved outside the release do not count.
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

-- Pass release id into character checklist (NOT_MEETABLE).
CREATE OR REPLACE FUNCTION public.fn_publish_check_pre_a5(p_release_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  failures jsonb := '[]'::jsonb;
  audio_shas text[] := '{}';
  image_shas text[] := '{}';
  item record;
  frag public.fragments%rowtype;
  grove public.groves%rowtype;
  rev public.fragment_revisions%rowtype;
  char_rec public.characters%rowtype;
  grp record;
  prereq_ok boolean;
  asset_rec public.audio_assets%rowtype;
  has_start boolean;
  base_dur int;
  base_ls int;
  base_le int;
  in_release boolean;
  result jsonb;
begin
  if auth.role() = 'authenticated'
     and not public.has_role(array['editor','admin']::public.staff_role[]) then
    raise exception 'editor required';
  end if;

  if not exists (select 1 from public.releases where id = p_release_id) then
    return jsonb_build_object(
      'ok', false,
      'failures', jsonb_build_array(public.fn_check_issue(
        'DEPENDENCY_UNPUBLISHED', 'error', 'release not found', 'release', p_release_id)),
      'asset_shas_to_publish', '[]'::jsonb,
      'image_shas_to_publish', '[]'::jsonb
    );
  end if;

  for item in
    select * from public.release_items where release_id = p_release_id
  loop
    if item.entity = 'revision' then
      select * into rev from public.fragment_revisions where id = item.entity_id;
      if not found then
        failures := failures || jsonb_build_array(public.fn_check_issue(
          'DEPENDENCY_UNPUBLISHED', 'error', 'revision missing', 'revision', item.entity_id));
        continue;
      end if;
      select * into frag from public.fragments where id = rev.fragment_id;
      select public.fn_entity_in_release_or_published(
        p_release_id, 'fragment', frag.id, array['published','retired']
      ) into in_release;
      if not in_release then
        failures := failures || jsonb_build_array(public.fn_check_issue(
          'DEPENDENCY_UNPUBLISHED', 'error', 'revision fragment not published or in release',
          'fragment', frag.id,
          jsonb_build_object('grove_id', frag.grove_id, 'fragment_id', frag.id)));
      end if;

      failures := failures || public.fn_check_revision_local(rev);

      for asset_rec in
        select a.* from public.revision_versions v
        join public.audio_assets a on a.id = v.narration_asset_id
        where v.revision_id = rev.id
      loop
        audio_shas := array_append(audio_shas, asset_rec.sha256);
      end loop;

    elsif item.entity = 'fragment' then
      select * into frag from public.fragments where id = item.entity_id;
      if not found then continue; end if;

      select public.fn_entity_in_release_or_published(
        p_release_id, 'grove', frag.grove_id, array['published']
      ) into in_release;
      if not in_release then
        failures := failures || jsonb_build_array(public.fn_check_issue(
          'DEPENDENCY_UNPUBLISHED', 'error', 'fragment grove not published or in release',
          'grove', frag.grove_id));
      end if;

      failures := failures || public.fn_check_fragment_local(frag);

      for grp in
        select g.id as group_id from public.fragment_prereq_groups g where g.fragment_id = frag.id
      loop
        if exists (select 1 from public.fragment_prereq_members m where m.group_id = grp.group_id) then
          select exists (
            select 1
            from public.fragment_prereq_members m
            join public.fragments rf on rf.id = m.requires_fragment_id
            where m.group_id = grp.group_id
              and public.fn_entity_in_release_or_published(
                p_release_id, 'fragment', rf.id, array['published','retired'])
          ) into prereq_ok;
          if not prereq_ok then
            failures := failures || jsonb_build_array(public.fn_check_issue(
              'PREREQ_UNPUBLISHED', 'error', 'prereq group unpublished', 'fragment', frag.id,
              jsonb_build_object('grove_id', frag.grove_id, 'fragment_id', frag.id)));
          end if;
        end if;
      end loop;

      if exists (
        select 1 from public.fragment_characters fc
        where fc.fragment_id = frag.id
          and not public.fn_entity_in_release_or_published(
            p_release_id, 'character', fc.character_id, array['published'])
      ) then
        failures := failures || jsonb_build_array(public.fn_check_issue(
          'DEPENDENCY_UNPUBLISHED', 'error', 'linked character not published or in release',
          'fragment', frag.id,
          jsonb_build_object('grove_id', frag.grove_id, 'fragment_id', frag.id)));
      end if;

    elsif item.entity = 'character' then
      select * into char_rec from public.characters where id = item.entity_id;
      if found then
        failures := failures || public.fn_check_character_local(char_rec, p_release_id);

        if char_rec.home_grove_id is not null
           and not public.fn_entity_in_release_or_published(
             p_release_id, 'grove', char_rec.home_grove_id, array['published']) then
          failures := failures || jsonb_build_array(public.fn_check_issue(
            'DEPENDENCY_UNPUBLISHED', 'error',
            'character home grove not published or in release',
            'character', char_rec.id,
            jsonb_build_object(
              'character_id', char_rec.id,
              'grove_id', char_rec.home_grove_id
            )));
        end if;
      end if;

      if exists (
        select 1 from public.characters c
        where c.id = item.entity_id
          and c.portrait_image_id is not null
          and not (
            exists (
              select 1 from public.release_items ri
              where ri.release_id = p_release_id and ri.entity = 'image' and ri.entity_id = c.portrait_image_id
            )
            or exists (
              select 1 from public.published_snapshots ps
              where ps.entity = 'image' and ps.entity_id = c.portrait_image_id
            )
          )
      ) then
        failures := failures || jsonb_build_array(public.fn_check_issue(
          'DEPENDENCY_UNPUBLISHED', 'error', 'character portrait not published or in release',
          'character', item.entity_id,
          jsonb_build_object('character_id', item.entity_id)));
      end if;

    elsif item.entity = 'image' then
      if exists (
        select 1 from public.image_assets i
        where i.id = item.entity_id
          and public.fn_l10n_blank(i.alt_text)
      ) then
        failures := failures || jsonb_build_array(public.fn_check_issue(
          'NO_ALT_TEXT', 'error', 'alt text required', 'image', item.entity_id));
      else
        select array_append(image_shas, i.sha256) into image_shas
        from public.image_assets i where i.id = item.entity_id;
      end if;

    elsif item.entity = 'music_cue' then
      select into base_dur, base_ls, base_le
        a.duration_ms, a.loop_start_ms, a.loop_end_ms
      from public.music_cue_stems s
      join public.audio_assets a on a.id = s.asset_id
      where s.cue_id = item.entity_id
      order by s.id limit 1;

      if exists (
        select 1 from public.music_cue_stems s
        join public.audio_assets a on a.id = s.asset_id
        where s.cue_id = item.entity_id
          and (a.duration_ms is distinct from base_dur
            or a.loop_start_ms is distinct from base_ls
            or a.loop_end_ms is distinct from base_le)
      ) then
        failures := failures || jsonb_build_array(public.fn_check_issue(
          'STEM_MISMATCH', 'error', 'stem duration/loop mismatch', 'music_cue', item.entity_id));
      end if;

      for asset_rec in
        select a.* from public.music_cue_stems s
        join public.audio_assets a on a.id = s.asset_id
        where s.cue_id = item.entity_id
      loop
        audio_shas := array_append(audio_shas, asset_rec.sha256);
        failures := failures || public.fn_check_audio_asset(asset_rec);
      end loop;

      if exists (
        select 1 from public.music_cues c
        where c.id = item.entity_id
          and c.music_zone_id is not null
          and not public.fn_entity_in_release_or_published(
            p_release_id, 'music_zone', c.music_zone_id, array['published'])
      ) then
        failures := failures || jsonb_build_array(public.fn_check_issue(
          'DEPENDENCY_UNPUBLISHED', 'error', 'cue zone missing', 'music_cue', item.entity_id));
      end if;

    elsif item.entity = 'ambience_profile' then
      if exists (
        select 1 from public.ambience_layers l
        where l.profile_id = item.entity_id
          and l.wildlife_call = true and l.speaker_safe = true
      ) then
        failures := failures || jsonb_build_array(public.fn_check_issue(
          'WILDLIFE_SPEAKER', 'error', 'wildlife_call cannot be speaker_safe',
          'ambience_profile', item.entity_id));
      end if;
      for asset_rec in
        select a.* from public.ambience_layers l
        join public.ambience_layer_assets la on la.layer_id = l.id
        join public.audio_assets a on a.id = la.asset_id
        where l.profile_id = item.entity_id
      loop
        audio_shas := array_append(audio_shas, asset_rec.sha256);
        failures := failures || public.fn_check_audio_asset(asset_rec);
      end loop;

    elsif item.entity = 'ambience_zone' then
      if exists (
        select 1 from public.ambience_zones z
        where z.id = item.entity_id
          and not (
            exists (
              select 1 from public.release_items ri
              where ri.release_id = p_release_id
                and ri.entity = 'ambience_profile' and ri.entity_id = z.profile_id
            )
            or exists (
              select 1 from public.published_snapshots ps
              where ps.entity = 'ambience_profile' and ps.entity_id = z.profile_id
            )
          )
      ) then
        failures := failures || jsonb_build_array(public.fn_check_issue(
          'DEPENDENCY_UNPUBLISHED', 'error', 'zone profile missing', 'ambience_zone', item.entity_id));
      end if;

    elsif item.entity = 'ui_cue' then
      select array_append(audio_shas, a.sha256) into audio_shas
      from public.ui_cues u
      join public.audio_assets a on a.id = u.asset_id
      where u.id = item.entity_id;
      for asset_rec in
        select a.* from public.ui_cues u
        join public.audio_assets a on a.id = u.asset_id
        where u.id = item.entity_id
      loop
        failures := failures || public.fn_check_audio_asset(asset_rec);
      end loop;
    end if;
  end loop;

  for grove in
    select g.* from public.groves g
    where exists (
      select 1 from public.release_items ri
      where ri.release_id = p_release_id and ri.entity = 'grove' and ri.entity_id = g.id
    )
  loop
    select exists (
      select 1 from public.fragments f
      where f.grove_id = grove.id
        and not exists (
          select 1 from public.fragment_prereq_groups g where g.fragment_id = f.id
        )
    ) into has_start;
    if not has_start then
      failures := failures || jsonb_build_array(public.fn_check_issue(
        'NO_START', 'warning', 'no fragment open from the start', 'grove', grove.id));
    end if;

    if not public.fn_grove_has_opening_root_publish(p_release_id, grove.id) then
      failures := failures || jsonb_build_array(public.fn_check_issue(
        'NO_ROOT', 'error', 'grove needs a published root for Embark',
        'grove', grove.id,
        jsonb_build_object('grove_id', grove.id)));
    end if;
  end loop;

  select coalesce(array_agg(distinct x), '{}'::text[]) into audio_shas from unnest(audio_shas) x;
  select coalesce(array_agg(distinct x), '{}'::text[]) into image_shas from unnest(image_shas) x;

  result := jsonb_build_object(
    'ok', not exists (
      select 1 from jsonb_array_elements(failures) e where e->>'severity' = 'error'
    ),
    'failures', failures,
    'asset_shas_to_publish', to_jsonb(coalesce(audio_shas, '{}'::text[])),
    'image_shas_to_publish', to_jsonb(coalesce(image_shas, '{}'::text[]))
  );

  update public.releases set last_check = result where id = p_release_id;
  return result;
end;
$function$
