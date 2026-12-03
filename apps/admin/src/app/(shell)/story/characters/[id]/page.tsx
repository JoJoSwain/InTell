import { notFound, redirect } from "next/navigation";
import {
  CARD_ROLE_MAX,
  FIELD_NOTE_MAX,
  computeTies,
  keyColor,
} from "@intell/shared";
import { createClient } from "@/lib/supabase/server";
import {
  canManageCharacters,
  canPublishRelease,
  isActiveStaff,
  loadStaff,
} from "@/lib/staff";
import { l10nEn } from "@/lib/geo";
import {
  ServerActionForm,
  ServerActionSubmit,
} from "@/components/server-action-form";
import { UnpublishButton } from "@/components/unpublish-button";
import { CardDescriptionCounter } from "@/components/card-description-counter";
import { CodePointCounter } from "@/components/code-point-counter";
import { saveCharacter } from "../actions";

type Props = { params: Promise<{ id: string }> };

export default async function CharacterDetailPage({ params }: Props) {
  const { id } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/sign-in");
  const staff = await loadStaff(supabase, user.id);
  if (!isActiveStaff(staff)) redirect("/no-access");

  const { data: character } = await supabase
    .from("characters")
    .select(
      "id, name, public_name, public_intro, notes, portrait_image_id, home_grove_id, status, has_card, leitmotif_asset_id, leitmotif_description, card_role, card_quote, card_quote_fragment_id",
    )
    .eq("id", id)
    .maybeSingle();
  if (!character) notFound();

  const { data: images } = await supabase
    .from("image_assets")
    .select("id, title")
    .order("title");

  const { data: motifs } = await supabase
    .from("audio_assets")
    .select("id, title, kind")
    .eq("kind", "music_moment")
    .order("title");

  const { data: groves } = await supabase
    .from("groves")
    .select("id, name, status, slug, music_key")
    .neq("status", "unpublished")
    .order("slug");

  const { data: featuredLinks } = await supabase
    .from("fragment_characters")
    .select(
      "fragment_id, fragments(id, title, status, grove_id, groves(slug, name))",
    )
    .eq("character_id", id);

  const { data: highlights } = await supabase
    .from("character_highlights")
    .select("slot, fragment_id, title")
    .eq("character_id", id)
    .order("slot");

  const highlightBySlot = new Map(
    (highlights ?? []).map((h) => [h.slot as number, h]),
  );

  type FeaturedOption = {
    fragmentId: string;
    label: string;
    status: string;
  };
  const featuredOptions: FeaturedOption[] = [];
  for (const row of featuredLinks ?? []) {
    const frag = row.fragments as unknown as {
      id: string;
      title: unknown;
      status: string;
      grove_id: string;
      groves: { slug: string; name: unknown } | null;
    } | null;
    if (!frag || frag.status === "retired") continue;
    const groveSlug = frag.groves?.slug ?? frag.grove_id.slice(0, 8);
    const title = l10nEn(frag.title) || frag.id.slice(0, 8);
    featuredOptions.push({
      fragmentId: frag.id,
      label: `${groveSlug} · ${title} (${frag.status})`,
      status: frag.status,
    });
  }
  featuredOptions.sort((a, b) => a.label.localeCompare(b.label));

  // Ties preview (published featuring only; same rules as pack build).
  const { data: allCarded } = await supabase
    .from("characters")
    .select("id, public_name, has_card")
    .eq("has_card", true);

  const { data: allFeaturing } = await supabase
    .from("fragment_characters")
    .select("fragment_id, character_id, fragments!inner(id, status)");

  const tieChars = (allCarded ?? []).map((c) => ({
    id: c.id as string,
    englishName: l10nEn(c.public_name) || (c.id as string).slice(0, 8),
    hasCard: Boolean(c.has_card),
  }));
  const tieLinks = (allFeaturing ?? []).map((row) => {
    const frag = row.fragments as unknown as { status: string } | null;
    return {
      fragmentId: String(row.fragment_id),
      characterId: String(row.character_id),
      fragmentStatus: frag?.status ?? "draft",
    };
  });
  const ties = computeTies(id, tieChars, tieLinks);
  const tieNames = ties.map((tid) => {
    const c = tieChars.find((x) => x.id === tid);
    return c?.englishName ?? tid.slice(0, 8);
  });

  const homeGrove = (groves ?? []).find((g) => g.id === character.home_grove_id);
  const homeKey =
    homeGrove?.music_key != null ? String(homeGrove.music_key).trim() : "";
  const swatch = homeKey ? keyColor(homeKey) : null;

  const editable = canManageCharacters(staff.role);
  const canUnpublish =
    canPublishRelease(staff.role) && character.status === "published";

  return (
    <main className="px-8 py-10">
      <h1 className="font-serif text-3xl font-semibold">
        {l10nEn(character.public_name) || character.name}
      </h1>
      <p className="mt-2 text-textMuted">
        {character.name} · {character.status}
      </p>
      {canUnpublish ? (
        <div className="mt-4">
          <UnpublishButton entity="character" id={character.id} />
        </div>
      ) : null}

      {editable ? (
        <ServerActionForm
          action={saveCharacter}
          className="mt-8 max-w-xl space-y-4"
        >
          <input type="hidden" name="id" value={character.id} />
          <label className="block text-sm">
            <span className="text-textMuted">Internal name</span>
            <input
              name="name"
              required
              defaultValue={character.name}
              aria-label="Internal name"
              className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2"
            />
          </label>
          <label className="block text-sm">
            <span className="text-textMuted">Public name (en)</span>
            <input
              name="public_name_en"
              defaultValue={l10nEn(character.public_name)}
              aria-label="Public name"
              className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2"
            />
          </label>

          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              name="has_card"
              value="true"
              defaultChecked={Boolean(character.has_card)}
              aria-label="Has a Chronicles card"
              className="size-4 rounded border-input"
            />
            <span>Has a Chronicles card</span>
          </label>

          <div className="block text-sm">
            <span className="text-textMuted">Card description (en)</span>
            <CardDescriptionCounter
              name="public_intro_en"
              defaultValue={l10nEn(character.public_intro)}
              aria-label="Card description"
            />
          </div>

          <div className="block text-sm">
            <span className="text-textMuted">Card role (en)</span>
            <CodePointCounter
              name="card_role_en"
              defaultValue={l10nEn(character.card_role)}
              max={CARD_ROLE_MAX}
              aria-label="Card role"
            />
          </div>

          <div className="block text-sm">
            <span className="text-textMuted">Field note (en)</span>
            <CodePointCounter
              name="card_quote_en"
              defaultValue={l10nEn(character.card_quote)}
              max={FIELD_NOTE_MAX}
              aria-label="Field note"
            />
          </div>
          <label className="block text-sm">
            <span className="text-textMuted">
              Field note fragment (must feature this character)
            </span>
            <select
              name="card_quote_fragment_id"
              defaultValue={character.card_quote_fragment_id ?? ""}
              aria-label="Field note fragment"
              className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2"
            >
              <option value="">(none)</option>
              {featuredOptions.map((opt) => (
                <option key={opt.fragmentId} value={opt.fragmentId}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>

          <label className="block text-sm">
            <span className="text-textMuted">
              Portrait (required to release)
            </span>
            <select
              name="portrait_image_id"
              defaultValue={character.portrait_image_id ?? ""}
              aria-label="Portrait image"
              className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2"
            >
              <option value="">(none)</option>
              {((images ?? []) as { id: string; title: string }[]).map((img) => (
                <option key={img.id} value={img.id}>
                  {img.title}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-sm">
            <span className="text-textMuted">
              Home grove (required to release)
            </span>
            <select
              name="home_grove_id"
              defaultValue={character.home_grove_id ?? ""}
              aria-label="Home grove"
              className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2"
            >
              <option value="">(none)</option>
              {(
                (groves ?? []) as {
                  id: string;
                  name: unknown;
                  status: string;
                  music_key: string | null;
                }[]
              ).map((g) => (
                <option key={g.id} value={g.id}>
                  {l10nEn(g.name) || g.id.slice(0, 8)} ({g.status}
                  {g.music_key ? ` · ${g.music_key}` : ""})
                </option>
              ))}
            </select>
          </label>

          {homeKey || ties.length > 0 ? (
            <div className="rounded-md border border-border p-3 text-sm">
              <p className="text-textMuted">Pack preview</p>
              {homeKey ? (
                <p className="mt-2 flex items-center gap-2">
                  <span
                    aria-hidden
                    className="inline-block size-4 rounded-full border border-border"
                    style={{ backgroundColor: swatch ?? "#ccc" }}
                  />
                  <span>
                    homeGroveKey: {homeKey}
                    {swatch ? ` · ${swatch}` : " · (unparsed key)"}
                  </span>
                </p>
              ) : (
                <p className="mt-2 text-textMuted">
                  homeGroveKey omitted (home grove has no music_key)
                </p>
              )}
              <p className="mt-2">
                ties:{" "}
                {tieNames.length > 0 ? tieNames.join(", ") : "(none yet)"}
              </p>
            </div>
          ) : null}

          <label className="block text-sm">
            <span className="text-textMuted">Leitmotif (music moment)</span>
            <select
              name="leitmotif_asset_id"
              defaultValue={character.leitmotif_asset_id ?? ""}
              aria-label="Leitmotif"
              className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2"
            >
              <option value="">(none)</option>
              {((motifs ?? []) as { id: string; title: string }[]).map((a) => (
                <option key={a.id} value={a.id}>
                  {a.title}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-sm">
            <span className="text-textMuted">Leitmotif description (en)</span>
            <input
              name="leitmotif_description_en"
              defaultValue={l10nEn(character.leitmotif_description)}
              aria-label="Leitmotif description"
              className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2"
            />
          </label>

          <fieldset className="space-y-3 rounded-md border border-input p-4">
            <legend className="px-1 text-sm font-medium">Highlights</legend>
            <p className="text-xs text-textMuted">
              Highlights update when this character is included in a release.
            </p>
            {([1, 2, 3] as const).map((slot) => {
              const existing = highlightBySlot.get(slot);
              return (
                <div key={slot} className="space-y-2 border-t border-border pt-3">
                  <p className="text-sm text-textMuted">Slot {slot}</p>
                  <label className="block text-sm">
                    <span className="text-textMuted">Fragment</span>
                    <select
                      name={`highlight_${slot}_fragment_id`}
                      defaultValue={existing?.fragment_id ?? ""}
                      aria-label={`Highlight ${slot} fragment`}
                      className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2"
                    >
                      <option value="">(none)</option>
                      {featuredOptions.map((opt) => (
                        <option key={opt.fragmentId} value={opt.fragmentId}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block text-sm">
                    <span className="text-textMuted">Title (en)</span>
                    <input
                      name={`highlight_${slot}_title_en`}
                      defaultValue={l10nEn(existing?.title)}
                      aria-label={`Highlight ${slot} title`}
                      className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2"
                    />
                  </label>
                </div>
              );
            })}
          </fieldset>

          <label className="block text-sm">
            <span className="text-textMuted">Notes (Story Notes)</span>
            <textarea
              name="notes"
              rows={6}
              defaultValue={character.notes ?? ""}
              aria-label="Character notes"
              className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2"
            />
          </label>
          <p className="text-xs text-textMuted">
            Status is not editable here (F1 guard).
          </p>
          <ServerActionSubmit aria-label="Save character">
            Save character
          </ServerActionSubmit>
        </ServerActionForm>
      ) : (
        <p className="mt-6 whitespace-pre-wrap text-sm">
          {character.notes || "(no notes)"}
        </p>
      )}
    </main>
  );
}
