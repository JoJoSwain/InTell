-- M8-A: Chronicles checklist codes on fn_check_character_local / publish_check.
begin;
select plan(10);

select set_config('request.jwt.claim.role', 'service_role', true);

-- Ensure River is carded with three featured highlights for the suite.
update public.characters
   set has_card = true,
       public_intro = '{"en":"River welcomes you to the refuge."}'::jsonb,
       leitmotif_asset_id = (
         select id from public.audio_assets
          where kind = 'music_moment' limit 1
       ),
       leitmotif_description = '{"en":"a rising three-note horn call"}'::jsonb
 where id = 'aaaaaaaa-bbbb-4ccc-8ddd-000000000020';

insert into public.fragment_characters (fragment_id, character_id, introduces, prominence)
values
  ('aaaaaaaa-bbbb-4ccc-8ddd-000000000030', 'aaaaaaaa-bbbb-4ccc-8ddd-000000000020', true, 'major'),
  ('aaaaaaaa-bbbb-4ccc-8ddd-000000000032', 'aaaaaaaa-bbbb-4ccc-8ddd-000000000020', false, 'minor'),
  ('aaaaaaaa-bbbb-4ccc-8ddd-000000000033', 'aaaaaaaa-bbbb-4ccc-8ddd-000000000020', false, 'minor')
on conflict do nothing;

delete from public.character_highlights
 where character_id = 'aaaaaaaa-bbbb-4ccc-8ddd-000000000020';
insert into public.character_highlights (character_id, slot, fragment_id, title)
values
  ('aaaaaaaa-bbbb-4ccc-8ddd-000000000020', 1, 'aaaaaaaa-bbbb-4ccc-8ddd-000000000030', '{"en":"At the gate"}'::jsonb),
  ('aaaaaaaa-bbbb-4ccc-8ddd-000000000020', 2, 'aaaaaaaa-bbbb-4ccc-8ddd-000000000032', '{"en":"Along the path"}'::jsonb),
  ('aaaaaaaa-bbbb-4ccc-8ddd-000000000020', 3, 'aaaaaaaa-bbbb-4ccc-8ddd-000000000033', '{"en":"Among the reeds"}'::jsonb);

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
      'NO_CARD_DESCRIPTION', 'CARD_DESCRIPTION_LONG',
      'HIGHLIGHT_NOT_FEATURED', 'NO_HIGHLIGHT_TITLE',
      'LEITMOTIF_WRONG_KIND'
    )
  ),
  'carded River with three featured highlights has no M8 card errors'
);

-- NO_CARD_DESCRIPTION
update public.characters
   set public_intro = '{}'::jsonb, has_card = true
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
    where f->>'code' = 'NO_CARD_DESCRIPTION'
  ),
  'NO_CARD_DESCRIPTION fires'
);

-- CARD_DESCRIPTION_LONG (241 code points)
update public.characters
   set public_intro = jsonb_build_object('en', repeat('x', 241))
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
    where f->>'code' = 'CARD_DESCRIPTION_LONG'
  ),
  'CARD_DESCRIPTION_LONG fires at 241 chars'
);

update public.characters
   set public_intro = '{"en":"River welcomes you to the refuge."}'::jsonb
 where id = 'aaaaaaaa-bbbb-4ccc-8ddd-000000000020';

-- HIGHLIGHT_NOT_FEATURED
insert into public.character_highlights (character_id, slot, fragment_id, title)
values (
  'aaaaaaaa-bbbb-4ccc-8ddd-000000000020',
  1,
  'aaaaaaaa-bbbb-4ccc-8ddd-000000000037',
  '{"en":"orphan"}'::jsonb
)
on conflict (character_id, slot) do update
  set fragment_id = excluded.fragment_id,
      title = excluded.title;

select ok(
  exists (
    select 1
    from jsonb_array_elements(
      public.fn_check_character_local(
        (select c from public.characters c
          where id = 'aaaaaaaa-bbbb-4ccc-8ddd-000000000020')
      )
    ) f
    where f->>'code' = 'HIGHLIGHT_NOT_FEATURED'
  ),
  'HIGHLIGHT_NOT_FEATURED fires'
);

-- restore featured highlight on frag1
update public.character_highlights
   set fragment_id = 'aaaaaaaa-bbbb-4ccc-8ddd-000000000030',
       title = '{"en":"At the gate"}'::jsonb
 where character_id = 'aaaaaaaa-bbbb-4ccc-8ddd-000000000020'
   and slot = 1;

-- NO_HIGHLIGHT_TITLE
update public.character_highlights
   set title = '{}'::jsonb
 where character_id = 'aaaaaaaa-bbbb-4ccc-8ddd-000000000020'
   and slot = 1;

select ok(
  exists (
    select 1
    from jsonb_array_elements(
      public.fn_check_character_local(
        (select c from public.characters c
          where id = 'aaaaaaaa-bbbb-4ccc-8ddd-000000000020')
      )
    ) f
    where f->>'code' = 'NO_HIGHLIGHT_TITLE'
  ),
  'NO_HIGHLIGHT_TITLE fires'
);

update public.character_highlights
   set title = '{"en":"At the gate"}'::jsonb
 where character_id = 'aaaaaaaa-bbbb-4ccc-8ddd-000000000020'
   and slot = 1;

-- LEITMOTIF_WRONG_KIND (point at a non-music_moment asset if one exists)
update public.characters
   set leitmotif_asset_id = (
     select id from public.audio_assets
      where kind <> 'music_moment'
      limit 1
   )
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
    where f->>'code' = 'LEITMOTIF_WRONG_KIND'
  ),
  'LEITMOTIF_WRONG_KIND fires'
);

update public.characters
   set leitmotif_asset_id = (
     select id from public.audio_assets where kind = 'music_moment' limit 1
   )
 where id = 'aaaaaaaa-bbbb-4ccc-8ddd-000000000020';

-- NO_LEITMOTIF warning
update public.characters
   set leitmotif_asset_id = null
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
    where f->>'code' = 'NO_LEITMOTIF' and f->>'severity' = 'warning'
  ),
  'NO_LEITMOTIF warning fires'
);

update public.characters
   set leitmotif_asset_id = (
     select id from public.audio_assets where kind = 'music_moment' limit 1
   )
 where id = 'aaaaaaaa-bbbb-4ccc-8ddd-000000000020';

-- FEW_HIGHLIGHTS
delete from public.character_highlights
 where character_id = 'aaaaaaaa-bbbb-4ccc-8ddd-000000000020'
   and slot = 3;

select ok(
  exists (
    select 1
    from jsonb_array_elements(
      public.fn_check_character_local(
        (select c from public.characters c
          where id = 'aaaaaaaa-bbbb-4ccc-8ddd-000000000020')
      )
    ) f
    where f->>'code' = 'FEW_HIGHLIGHTS' and f->>'severity' = 'warning'
  ),
  'FEW_HIGHLIGHTS warning fires'
);

insert into public.character_highlights (character_id, slot, fragment_id, title)
values (
  'aaaaaaaa-bbbb-4ccc-8ddd-000000000020',
  3,
  'aaaaaaaa-bbbb-4ccc-8ddd-000000000033',
  '{"en":"Among the reeds"}'::jsonb
);

-- NOT_MEETABLE: clear introduces
update public.fragment_characters
   set introduces = false
 where character_id = 'aaaaaaaa-bbbb-4ccc-8ddd-000000000020';

select ok(
  exists (
    select 1
    from jsonb_array_elements(
      public.fn_check_character_local(
        (select c from public.characters c
          where id = 'aaaaaaaa-bbbb-4ccc-8ddd-000000000020')
      )
    ) f
    where f->>'code' = 'NOT_MEETABLE' and f->>'severity' = 'warning'
  ),
  'NOT_MEETABLE warning fires'
);

update public.fragment_characters
   set introduces = true
 where character_id = 'aaaaaaaa-bbbb-4ccc-8ddd-000000000020'
   and fragment_id = 'aaaaaaaa-bbbb-4ccc-8ddd-000000000030';

-- publish_check surfaces character_id context for a card error
update public.characters
   set public_intro = '{}'::jsonb
 where id = 'aaaaaaaa-bbbb-4ccc-8ddd-000000000020';

select ok(
  exists (
    select 1
    from jsonb_array_elements(
      public.fn_publish_check('aaaaaaaa-bbbb-4ccc-8ddd-0000000000e0')->'failures'
    ) f
    where f->>'code' = 'NO_CARD_DESCRIPTION'
      and f->>'character_id' = 'aaaaaaaa-bbbb-4ccc-8ddd-000000000020'
  ),
  'NO_CARD_DESCRIPTION appears on publish_check with character_id'
);

select * from finish();
rollback;
