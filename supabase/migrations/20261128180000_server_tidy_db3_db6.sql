-- Server tidy (DB-3, DB-6).
--
-- DB-3: fn_device_rate_allow deletes expired windows with
--   WHERE endpoint = … AND window_start < …
-- The primary key starts with device_id, so that delete scanned the table.
-- Index (endpoint, window_start) matches the delete predicate.
--
-- DB-6: drop legacy fragments_staff. The view was last rewritten in M3a
-- (20261121100012) and froze its column list there; it went stale when A5
-- added beacon_asset_id / resolve_asset_id / teaser_locked_asset_id on
-- fragments. Row filter matched fragments_staff_select; nothing in apps or
-- edge functions read the view. Staff already select those columns from
-- public.fragments under RLS.

create index if not exists device_rate_limits_endpoint_window_start_idx
  on public.device_rate_limits (endpoint, window_start);

drop view if exists public.fragments_staff;
