/**
 * Opt-in entry for H3 landcover + pack→DirectorWorld.
 * Import from `@intell/shared/landcover` — never from the package root
 * (h3-js is Hermes-hostile; mobile must not evaluate it at app start).
 */
export {
  landcoverCellsAt,
  type LandcoverGrid,
} from "./geo/landcover";
export {
  directorFragmentVisibility,
  packToDirectorWorld,
  type PackToDirectorWorldOptions,
} from "./audio/packToDirectorWorld";
