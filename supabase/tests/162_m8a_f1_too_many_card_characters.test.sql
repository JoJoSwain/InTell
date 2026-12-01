-- M8-A F1: TOO_MANY_CARD_CHARACTERS warns at >3 carded links; silent at 3;
-- characters without has_card do not count.
begin;
select plan(4);

select set_config('request.jwt.claim.role', 'service_role', true);

-- Disposable characters (carded ×4 + one without a card)
insert into public.characters (
  id, name, status, has_card, public_intro, home_grove_id, portrait_image_id
) values
  ('bbbbbbbb-bbbb-4ccc-8ddd-162000000001', 'Card A', 'draft', true,
   '{"en":"A"}'::jsonb, 'aaaaaaaa-bbbb-4ccc-8ddd-000000000010',
   (select id from public.image_assets limit 1)),
  ('bbbbbbbb-bbbb-4ccc-8ddd-162000000002', 'Card B', 'draft', true,
   '{"en":"B"}'::jsonb, 'aaaaaaaa-bbbb-4ccc-8ddd-000000000010',
   (select id from public.image_assets limit 1)),
  ('bbbbbbbb-bbbb-4ccc-8ddd-162000000003', 'Card C', 'draft', true,
   '{"en":"C"}'::jsonb, 'aaaaaaaa-bbbb-4ccc-8ddd-000000000010',
   (select id from public.image_assets limit 1)),
  ('bbbbbbbb-bbbb-4ccc-8ddd-162000000004', 'Card D', 'draft', true,
   '{"en":"D"}'::jsonb, 'aaaaaaaa-bbbb-4ccc-8ddd-000000000010',
   (select id from public.image_assets limit 1)),
  ('bbbbbbbb-bbbb-4ccc-8ddd-162000000005', 'No Card', 'draft', false,
   '{}'::jsonb, 'aaaaaaaa-bbbb-4ccc-8ddd-000000000010',
   (select id from public.image_assets limit 1));

-- Use seed fragment "Beginning" (…0030); clear its character links for this test.
delete from public.fragment_characters
 where fragment_id = 'aaaaaaaa-bbbb-4ccc-8ddd-000000000030';

-- Exactly three carded → silent
insert into public.fragment_characters (
  fragment_id, character_id, introduces, prominence
) values
  ('aaaaaaaa-bbbb-4ccc-8ddd-000000000030', 'bbbbbbbb-bbbb-4ccc-8ddd-162000000001', true, 'major'),
  ('aaaaaaaa-bbbb-4ccc-8ddd-000000000030', 'bbbbbbbb-bbbb-4ccc-8ddd-162000000002', false, 'minor'),
  ('aaaaaaaa-bbbb-4ccc-8ddd-000000000030', 'bbbbbbbb-bbbb-4ccc-8ddd-162000000003', false, 'minor');

select ok(
  not exists (
    select 1
    from jsonb_array_elements(
      public.fn_check_fragment_local(
        (select f from public.fragments f
          where id = 'aaaaaaaa-bbbb-4ccc-8ddd-000000000030')
      )
    ) x
    where x->>'code' = 'TOO_MANY_CARD_CHARACTERS'
  ),
  'silent at three carded characters'
);

-- Fourth carded → warns
insert into public.fragment_characters (
  fragment_id, character_id, introduces, prominence
) values
  ('aaaaaaaa-bbbb-4ccc-8ddd-000000000030', 'bbbbbbbb-bbbb-4ccc-8ddd-162000000004', false, 'minor');

select ok(
  exists (
    select 1
    from jsonb_array_elements(
      public.fn_check_fragment_local(
        (select f from public.fragments f
          where id = 'aaaaaaaa-bbbb-4ccc-8ddd-000000000030')
      )
    ) x
    where x->>'code' = 'TOO_MANY_CARD_CHARACTERS'
      and x->>'severity' = 'warning'
      and x->>'entity' = 'fragment'
      and x->>'fragment_id' = 'aaaaaaaa-bbbb-4ccc-8ddd-000000000030'
      and x->>'message' ilike '%more than three characters with Chronicles cards%'
      and x->>'message' ilike '%Only three show in its map bubble%'
      and x->>'message' ilike '%Card A%'
      and x->>'message' ilike '%Card D%'
  ),
  'warns at four carded characters with fragment and names in the message'
);

-- Non-carded fifth does not change the count (still four carded → still warns)
insert into public.fragment_characters (
  fragment_id, character_id, introduces, prominence
) values
  ('aaaaaaaa-bbbb-4ccc-8ddd-000000000030', 'bbbbbbbb-bbbb-4ccc-8ddd-162000000005', false, 'minor');

select ok(
  exists (
    select 1
    from jsonb_array_elements(
      public.fn_check_fragment_local(
        (select f from public.fragments f
          where id = 'aaaaaaaa-bbbb-4ccc-8ddd-000000000030')
      )
    ) x
    where x->>'code' = 'TOO_MANY_CARD_CHARACTERS'
  ),
  'non-carded links do not clear the warning when four carded remain'
);

-- Drop one carded so only three carded + one non-carded remain → silent
delete from public.fragment_characters
 where fragment_id = 'aaaaaaaa-bbbb-4ccc-8ddd-000000000030'
   and character_id = 'bbbbbbbb-bbbb-4ccc-8ddd-162000000004';

select ok(
  not exists (
    select 1
    from jsonb_array_elements(
      public.fn_check_fragment_local(
        (select f from public.fragments f
          where id = 'aaaaaaaa-bbbb-4ccc-8ddd-000000000030')
      )
    ) x
    where x->>'code' = 'TOO_MANY_CARD_CHARACTERS'
  ),
  'ignores characters without a card (three carded + one without → silent)'
);

select * from finish();
rollback;
