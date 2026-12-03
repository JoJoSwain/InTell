-- PRIOR-TELLINGS-TITLES: writer-authored telling_title on fragment_revisions;
-- label-only edits allowed on published Contingency / original rows.

alter table public.fragment_revisions
  add column if not exists telling_title text;

alter table public.fragment_revisions
  drop constraint if exists fragment_revisions_telling_title_len;

alter table public.fragment_revisions
  add constraint fragment_revisions_telling_title_len
  check (
    telling_title is null
    or (
      char_length(btrim(telling_title)) between 1 and 60
      and telling_title = btrim(telling_title)
    )
  );

comment on column public.fragment_revisions.telling_title is
  'Prior Tellings label for the Contingency (or original) that starts an epoch; null on Corrections; listeners never see revision numbers.';

-- Allow authenticated UPDATE of non-draft when only telling_title + updated_at change.
create or replace function public.fn_fragment_revision_immutable()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if auth.role() = 'authenticated' and old.status is distinct from 'draft' then
    if tg_op = 'UPDATE'
       and new.id is not distinct from old.id
       and new.fragment_id is not distinct from old.fragment_id
       and new.revision_no is not distinct from old.revision_no
       and new.change_kind is not distinct from old.change_kind
       and new.status is not distinct from old.status
       and new.release_id is not distinct from old.release_id
       and new.change_note is not distinct from old.change_note
       and new.change_teaser is not distinct from old.change_teaser
       and new.created_by is not distinct from old.created_by
       and new.created_at is not distinct from old.created_at
    then
      -- telling_title and updated_at may differ (label fix only).
      return new;
    end if;
    raise exception 'published revisions are immutable'
      using errcode = '42501';
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

revoke all on function public.fn_fragment_revision_immutable() from public, anon;
grant execute on function public.fn_fragment_revision_immutable() to authenticated, service_role;
