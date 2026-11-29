-- H3 / ADM-1: atomic prerequisite-group and fragment-character replaces.
-- Functions only; no rewrite of existing story rows.
-- fragment_prereq_members.group_id is ON DELETE CASCADE from fragment_prereq_groups.

create or replace function public.fn_set_prereq_groups(
  p_fragment_id uuid,
  p_groups jsonb
)
returns void
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  v_group jsonb;
  v_member jsonb;
  v_group_ord int;
  v_member_ord int;
  v_group_id uuid;
  v_members jsonb;
  v_req uuid;
begin
  if p_fragment_id is null then
    raise exception 'fragment_id required' using errcode = '22023';
  end if;

  if p_groups is null or jsonb_typeof(p_groups) <> 'array' then
    raise exception 'p_groups must be a jsonb array' using errcode = '22023';
  end if;

  -- Validate shape before mutating.
  for v_group, v_group_ord in
    select value, ordinality::int - 1
      from jsonb_array_elements(p_groups) with ordinality
  loop
    if jsonb_typeof(v_group) <> 'object' then
      raise exception 'each prereq group must be an object' using errcode = '22023';
    end if;
    if not (v_group ? 'members') or jsonb_typeof(v_group->'members') <> 'array' then
      raise exception 'each prereq group needs a members array' using errcode = '22023';
    end if;
    for v_member in select value from jsonb_array_elements(v_group->'members')
    loop
      begin
        perform (v_member #>> '{}')::uuid;
      exception when others then
        raise exception 'prereq member must be a uuid' using errcode = '22023';
      end;
    end loop;
  end loop;

  delete from public.fragment_prereq_groups
   where fragment_id = p_fragment_id;

  -- RLS-based writability: if rows remain visible, the caller could not delete
  -- them (e.g. writer). Empty payload on a fragment with no groups is a no-op.
  if exists (
    select 1
      from public.fragment_prereq_groups
     where fragment_id = p_fragment_id
  ) then
    raise exception 'prerequisites not writable' using errcode = '42501';
  end if;

  for v_group, v_group_ord in
    select value, ordinality::int - 1
      from jsonb_array_elements(p_groups) with ordinality
  loop
    v_members := v_group->'members';
    if jsonb_array_length(v_members) = 0 then
      continue;
    end if;

    insert into public.fragment_prereq_groups (fragment_id, sort_order)
    values (p_fragment_id, v_group_ord)
    returning id into v_group_id;

    for v_member, v_member_ord in
      select value, ordinality::int - 1
        from jsonb_array_elements(v_members) with ordinality
    loop
      v_req := (v_member #>> '{}')::uuid;
      insert into public.fragment_prereq_members (group_id, requires_fragment_id, sort_order)
      values (v_group_id, v_req, v_member_ord);
    end loop;
  end loop;
end;
$$;

revoke all on function public.fn_set_prereq_groups(uuid, jsonb) from public, anon;
grant execute on function public.fn_set_prereq_groups(uuid, jsonb) to authenticated;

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
  v_card_line jsonb;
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
      v_card_line := v_link->'card_line';
    exception when others then
      raise exception 'invalid character link shape' using errcode = '22023';
    end;
    if v_character_id is null
       or v_prominence is null
       or v_introduces is null
       or v_card_line is null
       or jsonb_typeof(v_card_line) <> 'object' then
      raise exception 'invalid character link shape' using errcode = '22023';
    end if;
  end loop;

  delete from public.fragment_characters
   where fragment_id = p_fragment_id;

  for v_link in select value from jsonb_array_elements(p_links)
  loop
    insert into public.fragment_characters (
      fragment_id, character_id, prominence, introduces, card_line
    ) values (
      p_fragment_id,
      (v_link->>'character_id')::uuid,
      (v_link->>'prominence')::public.character_prominence,
      (v_link->>'introduces')::boolean,
      v_link->'card_line'
    );
  end loop;
end;
$$;

revoke all on function public.fn_set_fragment_characters(uuid, jsonb) from public, anon;
grant execute on function public.fn_set_fragment_characters(uuid, jsonb) to authenticated;
