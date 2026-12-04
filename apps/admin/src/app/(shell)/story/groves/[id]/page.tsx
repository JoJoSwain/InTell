import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import {
  canEditStory,
  canPublishRelease,
  canWriteStoryNotes,
  isActiveStaff,
  loadStaff,
} from "@/lib/staff";
import { coordsFromGeo, l10nEn } from "@/lib/geo";
import {
  ChecklistBadges,
  type ChecklistFailure,
} from "@/components/checklist-badges";
import {
  derivedGroveShapeJson,
  farPieceFailures,
} from "@/lib/grove-shape-preview";
import {
  formatHistoryMb,
  historyBytesByGrove,
  historyLargeWarning,
} from "@/lib/releases/history-size";
import {
  releaseBadgeKind,
  UnreleasedBadge,
} from "@/components/unreleased-badge";
import { UnpublishButton } from "@/components/unpublish-button";
import { GroveForm } from "../grove-form";
import { JourneyForm } from "../journey-form";
import { FragmentForm } from "../fragment-form";
import { PrereqGraph } from "../prereq-graph";

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ fragment?: string; new?: string; journeys?: string }>;
};

export default async function GroveDetailPage({ params, searchParams }: Props) {
  const { id } = await params;
  const sp = await searchParams;
  const journeyRemountKey =
    typeof sp.journeys === "string" && sp.journeys.length > 0
      ? sp.journeys
      : "initial";
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/sign-in");
  const staff = await loadStaff(supabase, user.id);
  if (!isActiveStaff(staff)) redirect("/no-access");

  const { data: grove } = await supabase
    .from("groves")
    .select(
      "id, region_id, slug, name, premise, website_url, gatherings_url, allows_speaker_wildlife_sounds, music_key, tempo_bpm, meter_beats, status",
    )
    .eq("id", id)
    .maybeSingle();
  if (!grove) notFound();

  const { data: journeys } = await supabase
    .from("grove_journeys")
    .select("mode, passage")
    .eq("grove_id", id);
  const journeyByMode = Object.fromEntries(
    ((journeys ?? []) as { mode: string; passage: unknown }[]).map((j) => [
      j.mode,
      l10nEn(j.passage),
    ]),
  );

  const { data: regions } = await supabase
    .from("regions")
    .select("id, name")
    .order("name");

  const { data: fragments } = await supabase
    .from("fragments")
    .select(
      "id, grove_id, title, teaser, tier, visibility, location_geojson, story_order, is_ending, trigger_radius_m, marker_code, indigeny_earth, indigeny_world, indigeny_body, beacon_asset_id, resolve_asset_id, teaser_locked_asset_id, status",
    )
    .eq("grove_id", id)
    .order("story_order");

  const { data: soundAssets } = await supabase
    .from("audio_assets")
    .select("id, title, kind")
    .in("kind", ["voice_cue", "sfx_oneshot", "music_stem"])
    .order("title");

  const shapeFragments = (fragments ?? []) as {
    id: string;
    tier: string;
    status: string;
    location_geojson: { coordinates?: number[] } | null;
  }[];
  const derivedShapeJson = derivedGroveShapeJson(shapeFragments);
  const farWarnings = farPieceFailures(id, shapeFragments);

  const { data: allFrags } = await supabase
    .from("fragments")
    .select("id, grove_id, title")
    .order("story_order");

  const fragIds = (fragments ?? []).map((f) => f.id as string);
  const { data: prereqGroups } = fragIds.length
    ? await supabase
        .from("fragment_prereq_groups")
        .select("id, fragment_id, sort_order")
        .in("fragment_id", fragIds)
        .order("sort_order")
    : { data: [] };

  const groupIds = (prereqGroups ?? []).map((g) => g.id as string);
  const { data: prereqMembers } = groupIds.length
    ? await supabase
        .from("fragment_prereq_members")
        .select("group_id, requires_fragment_id, sort_order")
        .in("group_id", groupIds)
        .order("sort_order")
    : { data: [] };

  const { data: characters } = await supabase
    .from("characters")
    .select("id, name")
    .order("name");

  const { data: fragChars } = fragIds.length
    ? await supabase
        .from("fragment_characters")
        .select("fragment_id, character_id, prominence, introduces, is_primary")
        .in("fragment_id", fragIds)
    : { data: [] };

  const { data: unreleased } = await supabase.rpc("fn_unreleased", {
    p_grove_id: id,
  });
  const unreleasedIds = new Set(
    ((unreleased ?? []) as { entity: string; entity_id: string }[]).map(
      (r) => r.entity_id,
    ),
  );
  const { data: groveSnaps } = await supabase
    .from("published_snapshots")
    .select("entity_id")
    .eq("entity", "grove")
    .eq("entity_id", id);
  const { data: fragSnaps } = fragIds.length
    ? await supabase
        .from("published_snapshots")
        .select("entity_id")
        .eq("entity", "fragment")
        .in("entity_id", fragIds)
    : { data: [] };
  const publishedIds = new Set([
    ...((groveSnaps ?? []).map((s) => s.entity_id as string)),
    ...((fragSnaps ?? []).map((s) => s.entity_id as string)),
  ]);

  let checklist: ChecklistFailure[] = [];
  {
    const { data: check } = await supabase.rpc("fn_draft_check", {
      p_grove_id: id,
    });
    const failures = (check as { failures?: ChecklistFailure[] } | null)
      ?.failures;
    if (Array.isArray(failures)) checklist = failures;
  }
  const historyBytes =
    (await historyBytesByGrove(supabase, [id])).get(id) ?? 0;
  const historyWarning = historyLargeWarning(id, historyBytes);
  checklist = [
    ...checklist,
    ...farWarnings,
    ...(historyWarning ? [historyWarning] : []),
  ];

  const canEdit = canEditStory(staff.role);
  const canNotes = canWriteStoryNotes(staff.role);
  const canUnpublish = canPublishRelease(staff.role);
  const addingNew = sp.new === "1" || sp.new === "true";
  const selectedId = addingNew ? undefined : (sp.fragment ?? fragIds[0]);
  const selected = selectedId
    ? (fragments ?? []).find((f) => f.id === selectedId)
    : undefined;

  const graphFragments = (
    (allFrags ?? []) as {
      id: string;
      grove_id: string;
      title: unknown;
    }[]
  ).map((f) => ({
    id: f.id,
    title: l10nEn(f.title) || f.id.slice(0, 8),
    groveId: f.grove_id,
    thisGrove: f.grove_id === id,
  }));

  const graphGroups = (prereqGroups ?? []).map((g) => ({
    fragmentId: g.fragment_id as string,
    members: (prereqMembers ?? [])
      .filter((m) => m.group_id === g.id)
      .map((m) => m.requires_fragment_id as string),
  }));

  const selectedGroups = selected
    ? (prereqGroups ?? [])
        .filter((g) => g.fragment_id === selected.id)
        .map((g) => ({
          members: (prereqMembers ?? [])
            .filter((m) => m.group_id === g.id)
            .map((m) => m.requires_fragment_id as string),
        }))
    : [];

  const selectedLinks = selected
    ? (
        (fragChars ?? []) as {
          fragment_id: string;
          character_id: string;
          prominence: string;
          introduces: boolean;
          is_primary: boolean;
        }[]
      )
        .filter((c) => c.fragment_id === selected.id)
        .map((c) => ({
          character_id: c.character_id,
          prominence: c.prominence,
          introduces: c.introduces,
          is_primary: c.is_primary === true,
        }))
    : [];

  return (
    <main className="px-8 py-10">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-serif text-3xl font-semibold">
            {l10nEn(grove.name) || grove.slug}
          </h1>
          <p className="mt-2 text-textMuted">{grove.slug}</p>
          <p className="mt-1 text-sm text-textMuted">
            Story history · {formatHistoryMb(historyBytes)} MB
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={`/sound/groves/${id}/cues`}
            className="text-sm text-primary underline"
            aria-label="Grove sound cues"
          >
            Sound cues
          </Link>
          <Link
            href={`/simulate/${id}`}
            className="text-sm text-primary underline"
            aria-label="Listening Simulator"
          >
            Simulator
          </Link>
          <UnreleasedBadge
            kind={releaseBadgeKind(grove.id, unreleasedIds, publishedIds)}
          />
          {canUnpublish && publishedIds.has(grove.id) ? (
            <UnpublishButton entity="grove" id={grove.id} />
          ) : null}
        </div>
      </div>

      {checklist.length ? (
        <div className="mt-4">
          <ChecklistBadges failures={checklist} />
        </div>
      ) : null}

      <section className="mt-8 max-w-xl">
        <h2 className="font-serif text-xl font-semibold">Grove</h2>
        <div className="mt-4">
          <GroveForm
            regions={(regions ?? []) as { id: string; name: string }[]}
            canEdit={canEdit}
            derivedShapeJson={derivedShapeJson}
            farPieceWarning={farWarnings[0]?.message ?? null}
            initial={{
              id: grove.id,
              region_id: grove.region_id,
              name_en: l10nEn(grove.name),
              premise_en: l10nEn(grove.premise),
              slug: grove.slug,
              website_url: grove.website_url ?? "",
              gatherings_url: grove.gatherings_url ?? "",
              allows_speaker_wildlife_sounds:
                grove.allows_speaker_wildlife_sounds,
              music_key: (grove as { music_key?: string | null }).music_key ?? null,
              tempo_bpm: (grove as { tempo_bpm?: number | null }).tempo_bpm ?? null,
              meter_beats:
                (grove as { meter_beats?: number | null }).meter_beats ?? 4,
            }}
          />
        </div>
      </section>

      <section className="mt-12 max-w-xl" aria-labelledby="journeys-heading">
        <h2 id="journeys-heading" className="font-serif text-xl font-semibold">
          Journey passages
        </h2>
        <div className="mt-4">
          <JourneyForm
            key={journeyRemountKey}
            groveId={grove.id}
            canEdit={canNotes}
            remountKey={journeyRemountKey}
            initial={{
              walk: journeyByMode.walk ?? "",
              bike: journeyByMode.bike ?? "",
              transit: journeyByMode.transit ?? "",
            }}
          />
        </div>
      </section>

      <section className="mt-12">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-serif text-xl font-semibold">Fragments</h2>
          {canEdit ? (
            <Link
              href={`/story/groves/${id}?new=1`}
              className="text-sm text-primary underline"
            >
              New fragment
            </Link>
          ) : null}
        </div>
        <ul className="mt-4 divide-y divide-border border-y border-border">
          {((fragments ?? []) as { id: string; title: unknown; visibility: string }[]).map(
            (f) => (
              <li
                key={f.id}
                className="flex flex-wrap items-center justify-between gap-2 py-2"
              >
                <Link
                  href={`/story/groves/${id}?fragment=${f.id}`}
                  className="text-primary hover:underline"
                  aria-current={f.id === selectedId ? "page" : undefined}
                >
                  {l10nEn(f.title) || f.id.slice(0, 8)}
                  {f.visibility === "physical" ? " · physical" : ""}
                </Link>
                <UnreleasedBadge
                  kind={releaseBadgeKind(f.id, unreleasedIds, publishedIds)}
                />
              </li>
            ),
          )}
          {(fragments ?? []).length === 0 ? (
            <li className="py-4 text-sm text-textMuted">No fragments yet.</li>
          ) : null}
        </ul>
      </section>

      {(fragments ?? []).length > 0 ? (
        <section className="mt-8">
          <h2 className="font-serif text-xl font-semibold">Graph</h2>
          <div className="mt-4">
            <PrereqGraph
              groveId={id}
              fragments={graphFragments}
              groups={graphGroups}
            />
          </div>
        </section>
      ) : null}

      <section className="mt-12 max-w-xl">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-serif text-xl font-semibold">
            {selected ? "Edit fragment" : "Add fragment"}
          </h2>
          {canUnpublish && selected && publishedIds.has(selected.id as string) ? (
            <UnpublishButton
              entity="fragment"
              id={selected.id as string}
            />
          ) : null}
        </div>
        <div className="mt-4">
          <FragmentForm
            key={selected ? `frag-${selected.id}` : "frag-new"}
            groveId={id}
            canEdit={canEdit}
            canNotes={canNotes}
            allFragments={graphFragments.map((f) => ({
              id: f.id,
              title: f.title,
              grove_id: f.groveId,
            }))}
            characters={(characters ?? []) as { id: string; name: string }[]}
            prereqGroups={selectedGroups}
            characterLinks={selectedLinks}
            soundAssets={(soundAssets ?? []).map((a) => ({
              id: a.id as string,
              title: String(a.title ?? a.id),
              kind: String(a.kind),
            }))}
            initial={
              selected
                ? (() => {
                    const loc = coordsFromGeo(selected.location_geojson);
                    return {
                      id: selected.id as string,
                      title_en: l10nEn(selected.title),
                      teaser_en: l10nEn(selected.teaser),
                      tier: selected.tier as string,
                      visibility: selected.visibility as string,
                      lat: loc?.lat ?? null,
                      lng: loc?.lng ?? null,
                      story_order: selected.story_order as number,
                      is_ending: selected.is_ending as boolean,
                      trigger_radius_m: selected.trigger_radius_m as number,
                      marker_code: (selected.marker_code as string | null) ?? null,
                      indigeny_earth: (selected.indigeny_earth as string) ?? "",
                      indigeny_world: (selected.indigeny_world as string) ?? "",
                      indigeny_body: (selected.indigeny_body as string) ?? "",
                      beacon_asset_id:
                        (selected.beacon_asset_id as string | null) ?? null,
                      resolve_asset_id:
                        (selected.resolve_asset_id as string | null) ?? null,
                      teaser_locked_asset_id:
                        (selected.teaser_locked_asset_id as string | null) ??
                        null,
                    };
                  })()
                : canEdit
                  ? {
                      title_en: "",
                      teaser_en: "",
                      tier: "leaf",
                      visibility: "standard",
                      lat: null,
                      lng: null,
                      story_order: (fragments ?? []).length,
                      is_ending: false,
                      trigger_radius_m: 10.67,
                      marker_code: null,
                      indigeny_earth: "",
                      indigeny_world: "",
                      indigeny_body: "",
                    }
                  : undefined
            }
          />
        </div>
      </section>
    </main>
  );
}
