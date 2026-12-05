-- HARDENING-1: Corrections never store a telling title.
-- Staging may already have rows, so clear any stragglers, then add the
-- check NOT VALID and VALIDATE it.

do $$
declare
  n int;
begin
  select count(*) into n
    from public.fragment_revisions
   where change_kind = 'correction'
     and telling_title is not null;
  if n > 0 then
    raise notice 'HARDENING-1: clearing telling_title on % correction row(s)', n;
    update public.fragment_revisions
       set telling_title = null
     where change_kind = 'correction'
       and telling_title is not null;
  else
    raise notice 'HARDENING-1: no correction has a telling_title';
  end if;
end $$;

alter table public.fragment_revisions
  drop constraint if exists fragment_revisions_correction_title_null;

alter table public.fragment_revisions
  add constraint fragment_revisions_correction_title_null
  check (change_kind <> 'correction' or telling_title is null)
  not valid;

alter table public.fragment_revisions
  validate constraint fragment_revisions_correction_title_null;

comment on constraint fragment_revisions_correction_title_null
  on public.fragment_revisions is
  'Corrections keep telling_title null; the epoch title lives on the Contingency that started it.';
