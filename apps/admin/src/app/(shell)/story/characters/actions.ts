"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import {
  CARD_DESCRIPTION_MAX,
  CARD_ROLE_MAX,
  FIELD_NOTE_MAX,
  codePointLength,
} from "@intell/shared";
import { createClient } from "@/lib/supabase/server";
import { canManageCharacters, isActiveStaff, loadStaff } from "@/lib/staff";
import { asL10n } from "@/lib/geo";
import {
  type ActionAuthResult,
  saveHref,
  serverActionError,
} from "@/lib/server-action-result";

async function requireCharacterWriter(): Promise<
  ActionAuthResult<{ supabase: Awaited<ReturnType<typeof createClient>> }>
> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/sign-in");
  const staff = await loadStaff(supabase, user.id);
  if (!isActiveStaff(staff) || !canManageCharacters(staff.role)) {
    return serverActionError("writer required");
  }
  return { ok: true, supabase };
}

const highlightSlotSchema = z.object({
  slot: z.number().int().min(1).max(3),
  fragment_id: z.string().uuid(),
  title_en: z.string(),
});

export async function saveCharacter(formData: FormData) {
  const auth = await requireCharacterWriter();
  if (!auth.ok) return auth;
  const { supabase } = auth;
  const id = String(formData.get("id") ?? "");
  const name = String(formData.get("name") ?? "").trim();
  const publicName = String(formData.get("public_name_en") ?? "").trim();
  const publicIntro = String(formData.get("public_intro_en") ?? "").trim();
  const notes = String(formData.get("notes") ?? "").trim() || null;
  const portrait = String(formData.get("portrait_image_id") ?? "").trim() || null;
  const homeGrove =
    String(formData.get("home_grove_id") ?? "").trim() || null;
  const hasCard = formData.get("has_card") === "on" || formData.get("has_card") === "true";
  const leitmotif =
    String(formData.get("leitmotif_asset_id") ?? "").trim() || null;
  const leitmotifDescription = String(
    formData.get("leitmotif_description_en") ?? "",
  ).trim();
  const cardRole = String(formData.get("card_role_en") ?? "").trim();
  const cardQuote = String(formData.get("card_quote_en") ?? "").trim();
  const cardQuoteFragment =
    String(formData.get("card_quote_fragment_id") ?? "").trim() || null;

  if (!name) return serverActionError("name required");
  if (hasCard && codePointLength(publicIntro) > CARD_DESCRIPTION_MAX) {
    return serverActionError(
      `card description must be at most ${CARD_DESCRIPTION_MAX} characters`,
    );
  }
  if (hasCard && codePointLength(cardRole) > CARD_ROLE_MAX) {
    return serverActionError(
      `card role must be at most ${CARD_ROLE_MAX} characters`,
    );
  }
  if (hasCard && codePointLength(cardQuote) > FIELD_NOTE_MAX) {
    return serverActionError(
      `field note must be at most ${FIELD_NOTE_MAX} characters`,
    );
  }
  const quoteBlank = cardQuote.length === 0;
  const fragSet = cardQuoteFragment != null;
  if ((quoteBlank && fragSet) || (!quoteBlank && !fragSet)) {
    return serverActionError(
      "field note quote and fragment must both be set or both empty",
    );
  }

  if (cardQuoteFragment && id) {
    const { data: feat } = await supabase
      .from("fragment_characters")
      .select("fragment_id, fragments!inner(id, status)")
      .eq("character_id", id)
      .eq("fragment_id", cardQuoteFragment)
      .maybeSingle();
    const frag = feat?.fragments as unknown as { status: string } | null;
    if (!feat) {
      return serverActionError(
        "field note fragment must feature this character",
      );
    }
    if (frag?.status === "retired") {
      return serverActionError("field note fragment must not be retired");
    }
  }

  if (leitmotif) {
    const { data: asset } = await supabase
      .from("audio_assets")
      .select("id, kind")
      .eq("id", leitmotif)
      .maybeSingle();
    if (!asset || asset.kind !== "music_moment") {
      return serverActionError("leitmotif must be a music_moment asset");
    }
  }

  const payload = {
    name,
    public_name: asL10n(publicName || name),
    public_intro: asL10n(publicIntro),
    notes,
    portrait_image_id: portrait,
    home_grove_id: homeGrove,
    has_card: hasCard,
    leitmotif_asset_id: leitmotif,
    leitmotif_description: asL10n(leitmotifDescription),
    card_role: asL10n(cardRole),
    card_quote: asL10n(cardQuote),
    card_quote_fragment_id: cardQuoteFragment,
  };

  let characterId = id;

  if (id) {
    const { error } = await supabase
      .from("characters")
      .update(payload)
      .eq("id", id);
    if (error) return serverActionError(error.message);
  } else {
    const { data, error } = await supabase
      .from("characters")
      .insert(payload)
      .select("id")
      .single();
    if (error) return serverActionError(error.message);
    characterId = data.id as string;
  }

  // Highlight slots (1–3); empty fragment clears that slot.
  if (characterId) {
    const rawHighlights: unknown[] = [];
    for (const slot of [1, 2, 3] as const) {
      const fragmentId = String(
        formData.get(`highlight_${slot}_fragment_id`) ?? "",
      ).trim();
      const titleEn = String(
        formData.get(`highlight_${slot}_title_en`) ?? "",
      ).trim();
      if (!fragmentId) continue;
      const parsed = highlightSlotSchema.safeParse({
        slot,
        fragment_id: fragmentId,
        title_en: titleEn,
      });
      if (!parsed.success) {
        return serverActionError(
          parsed.error.issues[0]?.message ?? "invalid highlight",
        );
      }
      rawHighlights.push({
        slot: parsed.data.slot,
        fragment_id: parsed.data.fragment_id,
        title: asL10n(parsed.data.title_en),
      });
    }

    const { error: hlError } = await supabase.rpc("fn_set_character_highlights", {
      p_character_id: characterId,
      p_highlights: rawHighlights,
    });
    if (hlError) return serverActionError(hlError.message);
  }

  revalidatePath("/story/characters");
  revalidatePath(`/story/characters/${characterId}`);
  return {
    ok: true as const,
    href: saveHref(`/story/characters/${characterId}`),
  };
}
