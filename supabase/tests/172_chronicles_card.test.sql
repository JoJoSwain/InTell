-- ADR 0011: card_role / card_quote / field-note checks on fn_check_character_local.
begin;
select plan(10);

select set_config('request.jwt.claim.role', 'service_role', true);

-- Baseline: carded River with role + complete field note on featuring published frag
update public.characters
   set has_card = true,
       public_intro = '{"en":"River welcomes you to the refuge."}'::jsonb,
       card_role = '{"en":"Guide"}'::jsonb,
       card_quote = '{"en":"Come walk with me."}'::jsonb,
       card_quote_fragment_id = 'aaaaaaaa-bbbb-4ccc-8ddd-000000000030',
       leitmotif_asset_id = (
         select id from public.audio_assets
          where kind = 'music_moment' limit 1
       )
 where id = 'aaaaaaaa-bbbb-4ccc-8ddd-000000000020';

insert into public.fragment_characters (fragment_id, character_id, introduces, prominence)
values
  ('aaaaaaaa-bbbb-4ccc-8ddd-000000000030', 'aaaaaaaa-bbbb-4ccc-8ddd-000000000020', true, 'major')
on conflict do nothing;

update public.fragments
   set status = 'published'
 where id = 'aaaaaaaa-bbbb-4ccc-8ddd-000000000030';

select ok(
  not exists (
    select 1
    from jsonb_array_elements(
      public.fn_check_character_local(
        (select c from public.characters c
          where id = 'aaaaaaaa-bbbb-4ccc-8ddd-000000000020')
      )
    ) f
    where f->>'code' in (
      'CARD_ROLE_LONG', 'FIELD_NOTE_LONG',
      'FIELD_NOTE_NOT_FEATURED', 'FIELD_NOTE_INCOMPLETE',
      'CARD_DESCRIPTION_LONG'
    )
  ),
  'carded River with role and field note has no ADR 0011 card errors'
);

-- Columns exist
select has_column('public', 'characters', 'card_role', 'card_role column');
select has_column('public', 'characters', 'card_quote', 'card_quote column');
select has_column(
  'public', 'characters', 'card_quote_fragment_id',
  'card_quote_fragment_id column'
);

-- NO_CARD_ROLE warning
update public.characters
   set card_role = '{}'::jsonb
 where id = 'aaaaaaaa-bbbb-4ccc-8ddd-000000000020';

select ok(
  exists (
    select 1
    from jsonb_array_elements(
      public.fn_check_character_local(
        (select c from public.characters c
          where id = 'aaaaaaaa-bbbb-4ccc-8ddd-000000000020')
      )
    ) f
    where f->>'code' = 'NO_CARD_ROLE' and f->>'severity' = 'warning'
  ),
  'NO_CARD_ROLE warning fires'
);

update public.characters
   set card_role = '{"en":"Guide"}'::jsonb
 where id = 'aaaaaaaa-bbbb-4ccc-8ddd-000000000020';

-- CARD_ROLE_LONG
update public.characters
   set card_role = jsonb_build_object('en', repeat('r', 29))
 where id = 'aaaaaaaa-bbbb-4ccc-8ddd-000000000020';

select ok(
  exists (
    select 1
    from jsonb_array_elements(
      public.fn_check_character_local(
        (select c from public.characters c
          where id = 'aaaaaaaa-bbbb-4ccc-8ddd-000000000020')
      )
    ) f
    where f->>'code' = 'CARD_ROLE_LONG'
  ),
  'CARD_ROLE_LONG fires at 29 chars'
);

update public.characters
   set card_role = '{"en":"Guide"}'::jsonb
 where id = 'aaaaaaaa-bbbb-4ccc-8ddd-000000000020';

-- FIELD_NOTE_LONG
update public.characters
   set card_quote = jsonb_build_object('en', repeat('q', 51))
 where id = 'aaaaaaaa-bbbb-4ccc-8ddd-000000000020';

select ok(
  exists (
    select 1
    from jsonb_array_elements(
      public.fn_check_character_local(
        (select c from public.characters c
          where id = 'aaaaaaaa-bbbb-4ccc-8ddd-000000000020')
      )
    ) f
    where f->>'code' = 'FIELD_NOTE_LONG'
  ),
  'FIELD_NOTE_LONG fires at 51 chars'
);

update public.characters
   set card_quote = '{"en":"Come walk with me."}'::jsonb
 where id = 'aaaaaaaa-bbbb-4ccc-8ddd-000000000020';

-- FIELD_NOTE_INCOMPLETE (quote without fragment)
update public.characters
   set card_quote_fragment_id = null
 where id = 'aaaaaaaa-bbbb-4ccc-8ddd-000000000020';

select ok(
  exists (
    select 1
    from jsonb_array_elements(
      public.fn_check_character_local(
        (select c from public.characters c
          where id = 'aaaaaaaa-bbbb-4ccc-8ddd-000000000020')
      )
    ) f
    where f->>'code' = 'FIELD_NOTE_INCOMPLETE'
  ),
  'FIELD_NOTE_INCOMPLETE fires when quote set without fragment'
);

-- FIELD_NOTE_NOT_FEATURED (frag2 / …031 features Keeper only, not River)
update public.characters
   set card_quote_fragment_id = 'aaaaaaaa-bbbb-4ccc-8ddd-000000000031'
 where id = 'aaaaaaaa-bbbb-4ccc-8ddd-000000000020';

select ok(
  exists (
    select 1
    from jsonb_array_elements(
      public.fn_check_character_local(
        (select c from public.characters c
          where id = 'aaaaaaaa-bbbb-4ccc-8ddd-000000000020')
      )
    ) f
    where f->>'code' = 'FIELD_NOTE_NOT_FEATURED'
  ),
  'FIELD_NOTE_NOT_FEATURED fires for non-featuring fragment'
);

-- Snapshot projection includes new fields
select ok(
  (public.fn_snapshot_projection(
     'character', 'aaaaaaaa-bbbb-4ccc-8ddd-000000000020'
   ) ? 'cardRole'),
  'character snapshot projection includes cardRole'
);

select * from finish();
rollback;
