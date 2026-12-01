-- M8-A follow-up: warn when a fragment links more than three carded characters
-- (ADR 0007 decision 7 / map story bubble shows at most three).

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

  -- Story bubble shows at most three Chronicles-card characters (ADR 0007 §7).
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

  return failures;
end;
$$;

revoke all on function public.fn_check_fragment_local(public.fragments)
  from public, anon, authenticated;
grant execute on function public.fn_check_fragment_local(public.fragments)
  to service_role;

comment on function public.fn_check_fragment_local(public.fragments) is
  'Fragment-local publish checklist; includes TOO_MANY_CARD_CHARACTERS warning (M8-A F1).';
