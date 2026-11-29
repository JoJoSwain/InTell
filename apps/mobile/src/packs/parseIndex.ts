import { PackIndexEntry } from "@intell/shared";

/**
 * Parse pack index entries one by one. A single invalid entry must not reject
 * the whole index (PX: null bbox broke sync when array().parse was used).
 */
export function parsePackIndexEntries(
  data: unknown,
  onSkip: (message: string) => void = (message) => {
    console.warn(message);
  },
): PackIndexEntry[] {
  if (!Array.isArray(data)) {
    throw new Error("pack index is not an array");
  }
  const out: PackIndexEntry[] = [];
  for (const raw of data) {
    const parsed = PackIndexEntry.safeParse(raw);
    if (parsed.success) {
      out.push(parsed.data);
      continue;
    }
    const row = raw as { scope?: unknown; id?: unknown } | null;
    const scope = typeof row?.scope === "string" ? row.scope : "?";
    const id = typeof row?.id === "string" ? row.id : "";
    const id8 = id.length >= 8 ? id.slice(0, 8) : id || "unknown";
    const issue = parsed.error.issues[0];
    const reason =
      issue?.path?.length ? String(issue.path[0]) : (issue?.message ?? "invalid");
    onSkip(`pack-index-skip ${scope} ${id8} ${reason}`);
  }
  return out;
}
