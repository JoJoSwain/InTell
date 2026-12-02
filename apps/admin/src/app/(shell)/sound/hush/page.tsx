import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import {
  canEditSound,
  canViewSound,
  isActiveStaff,
  loadStaff,
} from "@/lib/staff";
import { l10nEn } from "@/lib/geo";
import {
  ServerActionForm,
  ServerActionSubmit,
} from "@/components/server-action-form";
import { saveUiCue } from "../actions";

const CUE_KEYS = [
  {
    key: "hush_listen" as const,
    title: "Hush · Listen.",
    help: "Played during Hush (voice_cue).",
  },
  {
    key: "locked_cue" as const,
    title: "Locked line",
    help: "Standard locked line (default “Getting closer…”) for locked fragments (voice_cue).",
  },
];

export default async function HushListenPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/sign-in");
  const staff = await loadStaff(supabase, user.id);
  if (!isActiveStaff(staff) || !canViewSound(staff.role)) redirect("/no-access");

  const [{ data: cues }, { data: assets }, { data: regions }] = await Promise.all([
    supabase
      .from("ui_cues")
      .select("id, key, language, asset_id, region_id, status")
      .in("key", ["hush_listen", "locked_cue"])
      .order("key")
      .order("language"),
    supabase
      .from("audio_assets")
      .select("id, title, kind")
      .eq("kind", "voice_cue")
      .order("title"),
    supabase.from("regions").select("id, name"),
  ]);

  const regionName = new Map(
    ((regions ?? []) as { id: string; name: unknown }[]).map((r) => [
      r.id,
      l10nEn(r.name),
    ]),
  );
  const editable = canEditSound(staff.role);
  const voiceAssets = (assets ?? []) as { id: string; title: string }[];
  const cueRows = (cues ?? []) as {
    id: string;
    key: string;
    language: string;
    asset_id: string;
    region_id: string | null;
    status: string;
  }[];

  return (
    <main className="px-8 py-10">
      <h1 className="font-serif text-3xl font-semibold">Hush &amp; locked cues</h1>
      <p className="mt-2 text-sm text-textMuted">
        Region voice cues for Hush and locked fragments (ADR 0008).
      </p>

      {CUE_KEYS.map((section) => {
        const rows = cueRows.filter((c) => c.key === section.key);
        return (
          <section key={section.key} className="mt-10">
            <h2 className="font-serif text-xl font-semibold">{section.title}</h2>
            <p className="mt-1 text-sm text-textMuted">{section.help}</p>
            <ul className="mt-4 max-w-xl space-y-6">
              {rows.map((cue) => (
                <li key={cue.id} className="rounded-md border border-border p-4">
                  <p className="text-sm text-textMuted">
                    {cue.language}
                    {cue.region_id
                      ? ` · ${regionName.get(cue.region_id) ?? cue.region_id.slice(0, 8)}`
                      : " · all regions"}
                    {` · ${cue.status}`}
                  </p>
                  {editable ? (
                    <ServerActionForm action={saveUiCue} className="mt-3 space-y-3">
                      <input type="hidden" name="id" value={cue.id} />
                      <input type="hidden" name="key" value={cue.key} />
                      <label className="block text-sm">
                        <span className="text-textMuted">Voice cue asset</span>
                        <select
                          name="asset_id"
                          required
                          defaultValue={cue.asset_id}
                          aria-label={`${section.title} asset`}
                          className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2"
                        >
                          {voiceAssets.map((a) => (
                            <option key={a.id} value={a.id}>
                              {a.title}
                            </option>
                          ))}
                        </select>
                      </label>
                      <ServerActionSubmit aria-label={`Save ${section.title}`}>
                        Save
                      </ServerActionSubmit>
                    </ServerActionForm>
                  ) : (
                    <p className="mt-2 text-sm">
                      {voiceAssets.find((a) => a.id === cue.asset_id)?.title ??
                        cue.asset_id.slice(0, 8)}
                    </p>
                  )}
                </li>
              ))}
              {rows.length === 0 ? (
                <li className="text-sm text-textMuted">
                  No <code className="text-xs">{section.key}</code> ui_cues rows.
                </li>
              ) : null}
            </ul>
          </section>
        );
      })}
    </main>
  );
}
