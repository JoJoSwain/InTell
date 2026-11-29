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
import { saveHushListenCue } from "../actions";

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
      .eq("key", "hush_listen")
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

  return (
    <main className="px-8 py-10">
      <h1 className="font-serif text-3xl font-semibold">Hush listen cue</h1>
      <p className="mt-2 text-sm text-textMuted">
        Asset for <code className="text-xs">ui_cues.hush_listen</code> (voice_cue
        only).
      </p>

      <ul className="mt-8 max-w-xl space-y-6">
        {((cues ?? []) as {
          id: string;
          language: string;
          asset_id: string;
          region_id: string | null;
          status: string;
        }[]).map((cue) => (
          <li key={cue.id} className="rounded-md border border-border p-4">
            <p className="text-sm text-textMuted">
              {cue.language}
              {cue.region_id
                ? ` · ${regionName.get(cue.region_id) ?? cue.region_id.slice(0, 8)}`
                : " · all regions"}
              {` · ${cue.status}`}
            </p>
            {editable ? (
              <ServerActionForm action={saveHushListenCue} className="mt-3 space-y-3">
                <input type="hidden" name="id" value={cue.id} />
                <label className="block text-sm">
                  <span className="text-textMuted">Voice cue asset</span>
                  <select
                    name="asset_id"
                    required
                    defaultValue={cue.asset_id}
                    aria-label="Hush listen asset"
                    className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2"
                  >
                    {voiceAssets.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.title}
                      </option>
                    ))}
                  </select>
                </label>
                <ServerActionSubmit aria-label="Save hush listen cue">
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
        {(cues ?? []).length === 0 ? (
          <li className="text-sm text-textMuted">No hush_listen ui_cues rows.</li>
        ) : null}
      </ul>
    </main>
  );
}
