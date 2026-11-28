-- PX: get_pack_index never emits a null/invalid region bbox; regions.bounds required.
-- A null regions.bounds made the index emit bbox: null (or [null×4]), which the phone
-- parsed with PackIndexEntry.array().parse and rejected the whole index.

-- ---------------------------------------------------------------------------
-- 1. Backfill any null bounds before NOT NULL
-- ---------------------------------------------------------------------------
-- Prefer envelope of latest live grove pack bboxes in the region.
update public.regions r
set bounds = sub.env
from (
  select
    g.region_id,
    extensions.ST_SetSRID(
      extensions.ST_MakeEnvelope(
        min(pb.bbox[1]),
        min(pb.bbox[2]),
        max(pb.bbox[3]),
        max(pb.bbox[4]),
        4326
      ),
      4326
    )::extensions.geography as env
  from (
    select distinct on (pb.scope_id)
      pb.scope_id,
      pb.bbox
    from public.pack_builds pb
    where pb.scope = 'grove'
      and pb.live = true
      and pb.bbox is not null
      and cardinality(pb.bbox) = 4
      and pb.bbox[1] is not null
      and pb.bbox[2] is not null
      and pb.bbox[3] is not null
      and pb.bbox[4] is not null
    order by pb.scope_id, pb.id desc
  ) pb
  join public.groves g on g.id = pb.scope_id
  group by g.region_id
) sub
where r.id = sub.region_id
  and r.bounds is null;

-- Last resort: 1 km buffer around sun_reference (always present since M3a).
update public.regions
set bounds = extensions.ST_Buffer(sun_reference, 1000)
where bounds is null;

alter table public.regions
  alter column bounds set not null;

-- ---------------------------------------------------------------------------
-- 2. Admin upsert: bounds required (no silent null)
-- ---------------------------------------------------------------------------
create or replace function public.fn_admin_upsert_region(
  p_id uuid,
  p_name text,
  p_slug text,
  p_timezone text,
  p_sun_wkt text,
  p_bounds_geojson text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_sun extensions.geography(Point, 4326);
  v_bounds extensions.geography(Polygon, 4326);
begin
  if not public.has_role(array['editor','admin']::public.staff_role[]) then
    raise exception 'editor or admin required' using errcode = '42501';
  end if;

  if p_bounds_geojson is null or length(trim(p_bounds_geojson)) = 0 then
    raise exception 'region bounds are required' using errcode = '22023';
  end if;

  v_sun := extensions.ST_GeogFromText('SRID=4326;' || p_sun_wkt);
  v_bounds := extensions.ST_GeomFromGeoJSON(p_bounds_geojson)::extensions.geography;

  if p_id is null then
    insert into public.regions (name, slug, timezone, sun_reference, bounds)
    values (p_name, p_slug, p_timezone, v_sun, v_bounds)
    returning id into v_id;
  else
    update public.regions
       set name = p_name,
           slug = p_slug,
           timezone = p_timezone,
           sun_reference = v_sun,
           bounds = v_bounds
     where id = p_id
    returning id into v_id;
    if v_id is null then
      raise exception 'region not found' using errcode = 'P0002';
    end if;
  end if;

  return v_id;
end;
$$;

revoke all on function public.fn_admin_upsert_region(uuid, text, text, text, text, text)
  from public, anon;
grant execute on function public.fn_admin_upsert_region(uuid, text, text, text, text, text)
  to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 3. get_pack_index: never emit null bbox; region falls back to live grove union
-- ---------------------------------------------------------------------------
create or replace function public.get_pack_index()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  result jsonb := '[]'::jsonb;
begin
  select coalesce(jsonb_agg(to_jsonb(t) order by t.scope, t.id), '[]'::jsonb)
  into result
  from (
    select distinct on (pb.scope, pb.scope_id)
      pb.scope,
      pb.scope_id as id,
      pb.version,
      pb.manifest_path as "manifestPath",
      pb.manifest_sha256 as "manifestSha256",
      pb.bytes_total as "bytesTotal",
      case
        when pb.scope = 'grove' then g.name
        else jsonb_build_object('en', r.name)
      end as name,
      case
        when pb.scope = 'grove' then pb.bbox
        when r.bounds is not null then
          array[
            extensions.ST_XMin(r.bounds::extensions.geometry),
            extensions.ST_YMin(r.bounds::extensions.geometry),
            extensions.ST_XMax(r.bounds::extensions.geometry),
            extensions.ST_YMax(r.bounds::extensions.geometry)
          ]::double precision[]
        else (
          -- Union of latest live grove pack bboxes in this region
          select array[
            min(lg.bbox[1]),
            min(lg.bbox[2]),
            max(lg.bbox[3]),
            max(lg.bbox[4])
          ]::double precision[]
          from (
            select distinct on (pb2.scope_id)
              pb2.bbox,
              g2.region_id
            from public.pack_builds pb2
            join public.groves g2 on g2.id = pb2.scope_id
            left join public.published_snapshots gs2
              on gs2.entity = 'grove' and gs2.entity_id = g2.id
            where pb2.scope = 'grove'
              and pb2.live = true
              and pb2.bbox is not null
              and cardinality(pb2.bbox) = 4
              and pb2.bbox[1] is not null
              and (gs2.data->>'status') = 'published'
              and g2.region_id = r.id
            order by pb2.scope_id, pb2.id desc
          ) lg
        )
      end as bbox,
      case
        when pb.scope = 'grove'
             and pb.opening_lat is not null
             and pb.opening_lng is not null
        then jsonb_build_object('lat', pb.opening_lat, 'lng', pb.opening_lng)
        else null
      end as opening
    from public.pack_builds pb
    left join public.groves g
      on pb.scope = 'grove' and g.id = pb.scope_id
    left join public.regions r
      on pb.scope = 'region' and r.id = pb.scope_id
    left join public.published_snapshots gs
      on pb.scope = 'grove' and gs.entity = 'grove' and gs.entity_id = pb.scope_id
    where pb.live = true
      and (
        (pb.scope = 'grove' and (gs.data->>'status') = 'published' and pb.bbox is not null)
        or (pb.scope = 'region' and r.id is not null)
      )
    order by pb.scope, pb.scope_id, pb.id desc
  ) t
  where t.bbox is not null
    and cardinality(t.bbox) = 4
    and t.bbox[1] is not null
    and t.bbox[2] is not null
    and t.bbox[3] is not null
    and t.bbox[4] is not null;

  select coalesce(
    jsonb_agg(
      case
        when e ? 'opening' and e->'opening' = 'null'::jsonb then e - 'opening'
        else e
      end
      order by e->>'scope', e->>'id'
    ),
    '[]'::jsonb
  )
  into result
  from jsonb_array_elements(result) e;

  return result;
end;
$$;

revoke all on function public.get_pack_index() from public;
grant execute on function public.get_pack_index() to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 4. Computed GeoJSON for admin region form (PostgREST returns EWKB otherwise)
-- ---------------------------------------------------------------------------
create or replace function public.bounds_geojson(r public.regions)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select extensions.ST_AsGeoJSON(r.bounds)::jsonb;
$$;

revoke all on function public.bounds_geojson(public.regions) from public, anon;
grant execute on function public.bounds_geojson(public.regions) to authenticated, service_role;
