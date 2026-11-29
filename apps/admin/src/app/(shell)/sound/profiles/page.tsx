import Link from "next/link";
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
import {
  createAmbienceProfile,
  duplicateAmbienceProfile,
} from "../actions";

export default async function AmbienceProfilesPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/sign-in");
  const staff = await loadStaff(supabase, user.id);
  if (!isActiveStaff(staff) || !canViewSound(staff.role)) redirect("/no-access");

  const { data: profiles } = await supabase
    .from("ambience_profiles")
    .select("id, slug, name, description, density, region_id")
    .order("slug");

  const { data: regions } = await supabase.from("regions").select("id, name");
  const regionName = new Map(
    ((regions ?? []) as { id: string; name: unknown }[]).map((r) => [
      r.id,
      l10nEn(r.name),
    ]),
  );
  const editable = canEditSound(staff.role);

  return (
    <main className="px-8 py-10">
      <h1 className="font-serif text-3xl font-semibold">Ambience profiles</h1>
      <p className="mt-2 text-sm text-textMuted">
        Day and Night layers per profile. Density drives live weighting on site.
      </p>

      {editable ? (
        <section className="mt-8 max-w-xl" aria-labelledby="create-profile-heading">
          <h2 id="create-profile-heading" className="font-serif text-xl font-semibold">
            Create profile
          </h2>
          <ServerActionForm
            action={createAmbienceProfile}
            className="mt-4 space-y-3 rounded-md border border-border p-4"
          >
            <label className="block text-sm">
              <span className="text-textMuted">Slug</span>
              <input
                name="slug"
                required
                aria-label="Profile slug"
                className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2"
              />
            </label>
            <label className="block text-sm">
              <span className="text-textMuted">Name</span>
              <input
                name="name"
                required
                aria-label="Profile name"
                className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2"
              />
            </label>
            <label className="block text-sm">
              <span className="text-textMuted">Region</span>
              <select
                name="region_id"
                aria-label="Profile region"
                className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2"
                defaultValue={(regions ?? [])[0]?.id ?? ""}
              >
                <option value="">—</option>
                {((regions ?? []) as { id: string; name: unknown }[]).map((r) => (
                  <option key={r.id} value={r.id}>
                    {l10nEn(r.name) || r.id.slice(0, 8)}
                  </option>
                ))}
              </select>
            </label>
            <ServerActionSubmit aria-label="Create ambience profile">
              Create profile
            </ServerActionSubmit>
          </ServerActionForm>
        </section>
      ) : null}

      <ul className="mt-8 divide-y divide-border border-y border-border">
        {((profiles ?? []) as {
          id: string;
          slug: string;
          name: string;
          description: string | null;
          density: number;
          region_id: string | null;
        }[]).map((p) => (
          <li
            key={p.id}
            className="flex flex-wrap items-start justify-between gap-4 py-3"
          >
            <div>
              <Link
                href={`/sound/profiles/${p.id}`}
                className="font-medium text-primary hover:underline"
                aria-label={`Open profile ${p.slug}`}
              >
                {p.slug}
              </Link>
              <p className="text-sm text-textMuted">
                {p.name}
                {p.region_id ? ` · ${regionName.get(p.region_id) ?? ""}` : ""}
                {` · density ${p.density}`}
              </p>
            </div>
            {editable ? (
              <ServerActionForm
                action={duplicateAmbienceProfile}
                className="flex flex-wrap items-end gap-2"
              >
                <input type="hidden" name="source_id" value={p.id} />
                <label className="block text-xs">
                  <span className="text-textMuted">New slug</span>
                  <input
                    name="slug"
                    required
                    defaultValue={`${p.slug}-copy`}
                    aria-label={`Duplicate slug for ${p.slug}`}
                    className="mt-1 w-40 rounded-md border border-input bg-background px-2 py-1"
                  />
                </label>
                <label className="block text-xs">
                  <span className="text-textMuted">New name</span>
                  <input
                    name="name"
                    required
                    defaultValue={`${p.name} (copy)`}
                    aria-label={`Duplicate name for ${p.slug}`}
                    className="mt-1 w-44 rounded-md border border-input bg-background px-2 py-1"
                  />
                </label>
                <ServerActionSubmit aria-label={`Duplicate profile ${p.slug}`}>
                  Duplicate
                </ServerActionSubmit>
              </ServerActionForm>
            ) : null}
          </li>
        ))}
        {(profiles ?? []).length === 0 ? (
          <li className="py-4 text-sm text-textMuted">No profiles yet.</li>
        ) : null}
      </ul>
    </main>
  );
}
