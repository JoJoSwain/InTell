-- HARDENING-1: correction titles are null; every fragment_revisions column
-- is classified for the immutability allowlist.
begin;
select plan(17);

select set_config('request.jwt.claim.role', 'service_role', true);

select is(
  (
    select count(*)::int
      from public.fragment_revisions
     where change_kind = 'correction'
       and telling_title is not null
  ),
  0::int,
  'no existing correction has a telling_title'
);

select ok(
  (
    select convalidated
      from pg_constraint
     where conname = 'fragment_revisions_correction_title_null'
       and conrelid = 'public.fragment_revisions'::regclass
  ),
  'correction title constraint is validated'
);

select throws_ok(
  $$update public.fragment_revisions
       set telling_title = 'Not a correction title'
     where id = 'aaaaaaaa-bbbb-4ccc-8ddd-00000000004b'$$,
  '23514',
  null,
  'correction cannot store a telling_title'
);

select lives_ok(
  $$update public.fragment_revisions
       set telling_title = 'First light'
     where fragment_id = 'aaaaaaaa-bbbb-4ccc-8ddd-000000000030'
       and revision_no = 1$$,
  'contingency may store a telling_title'
);

-- Classified columns. A new column fails until it is added here as frozen
-- (and checked in fn_fragment_revision_immutable) or mutable.
select is(
  (
    select array_agg(column_name::text order by column_name)
      from information_schema.columns
     where table_schema = 'public'
       and table_name = 'fragment_revisions'
  ),
  array[
    'change_kind', 'change_note', 'change_teaser', 'created_at', 'created_by',
    'fragment_id', 'id', 'release_id', 'revision_no', 'status',
    'telling_title', 'updated_at'
  ]::text[],
  'every fragment_revisions column is classified'
);

select ok(
  position(
    'new.id is not distinct from old.id'
    in pg_get_functiondef('public.fn_fragment_revision_immutable()'::regprocedure)
  ) > 0,
  'id is frozen'
);
select ok(
  position(
    'new.fragment_id is not distinct from old.fragment_id'
    in pg_get_functiondef('public.fn_fragment_revision_immutable()'::regprocedure)
  ) > 0,
  'fragment_id is frozen'
);
select ok(
  position(
    'new.revision_no is not distinct from old.revision_no'
    in pg_get_functiondef('public.fn_fragment_revision_immutable()'::regprocedure)
  ) > 0,
  'revision_no is frozen'
);
select ok(
  position(
    'new.change_kind is not distinct from old.change_kind'
    in pg_get_functiondef('public.fn_fragment_revision_immutable()'::regprocedure)
  ) > 0,
  'change_kind is frozen'
);
select ok(
  position(
    'new.status is not distinct from old.status'
    in pg_get_functiondef('public.fn_fragment_revision_immutable()'::regprocedure)
  ) > 0,
  'status is frozen'
);
select ok(
  position(
    'new.release_id is not distinct from old.release_id'
    in pg_get_functiondef('public.fn_fragment_revision_immutable()'::regprocedure)
  ) > 0,
  'release_id is frozen'
);
select ok(
  position(
    'new.change_note is not distinct from old.change_note'
    in pg_get_functiondef('public.fn_fragment_revision_immutable()'::regprocedure)
  ) > 0,
  'change_note is frozen'
);
select ok(
  position(
    'new.change_teaser is not distinct from old.change_teaser'
    in pg_get_functiondef('public.fn_fragment_revision_immutable()'::regprocedure)
  ) > 0,
  'change_teaser is frozen'
);
select ok(
  position(
    'new.created_by is not distinct from old.created_by'
    in pg_get_functiondef('public.fn_fragment_revision_immutable()'::regprocedure)
  ) > 0,
  'created_by is frozen'
);
select ok(
  position(
    'new.created_at is not distinct from old.created_at'
    in pg_get_functiondef('public.fn_fragment_revision_immutable()'::regprocedure)
  ) > 0,
  'created_at is frozen'
);
select ok(
  position(
    'new.telling_title is not distinct from old.telling_title'
    in pg_get_functiondef('public.fn_fragment_revision_immutable()'::regprocedure)
  ) = 0,
  'telling_title is label-mutable'
);
select ok(
  position(
    'new.updated_at is not distinct from old.updated_at'
    in pg_get_functiondef('public.fn_fragment_revision_immutable()'::regprocedure)
  ) = 0,
  'updated_at is label-mutable'
);

select * from finish();
rollback;
