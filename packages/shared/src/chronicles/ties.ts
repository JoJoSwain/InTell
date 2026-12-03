/**
 * Build pack `ties` for a Chronicles character (ADR 0011).
 * Counts only published, non-retired featuring fragments; orders by shared
 * count desc, then English name, then id; excludes self and uncarded; caps at 3.
 */

export type TiesCharacter = {
  id: string;
  /** English public name for stable ordering. */
  englishName: string;
  hasCard: boolean;
};

export type TiesFeaturingLink = {
  fragmentId: string;
  characterId: string;
  /** Fragment publish status; only `published` counts. */
  fragmentStatus: string;
};

export const TIES_MAX = 3;

export function computeTies(
  characterId: string,
  characters: readonly TiesCharacter[],
  links: readonly TiesFeaturingLink[],
): string[] {
  const publishedLinks = links.filter(
    (l) => l.fragmentStatus === "published",
  );

  const myFrags = new Set(
    publishedLinks
      .filter((l) => l.characterId === characterId)
      .map((l) => l.fragmentId),
  );
  if (myFrags.size === 0) return [];

  const carded = characters.filter(
    (c) => c.hasCard && c.id !== characterId,
  );

  const scored = carded.map((c) => {
    const theirFrags = new Set(
      publishedLinks
        .filter((l) => l.characterId === c.id)
        .map((l) => l.fragmentId),
    );
    let shared = 0;
    for (const fid of myFrags) {
      if (theirFrags.has(fid)) shared += 1;
    }
    return { id: c.id, englishName: c.englishName, shared };
  });

  return scored
    .filter((s) => s.shared > 0)
    .sort(
      (a, b) =>
        b.shared - a.shared ||
        a.englishName.localeCompare(b.englishName) ||
        a.id.localeCompare(b.id),
    )
    .slice(0, TIES_MAX)
    .map((s) => s.id);
}
