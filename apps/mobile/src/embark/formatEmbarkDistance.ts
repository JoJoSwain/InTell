import {
  formatFeet,
  metersToMiles,
} from "@intell/shared";

/** Straight-line or route distance for Embark UI (feet / miles). */
export function formatEmbarkDistance(meters: number): string {
  if (!Number.isFinite(meters) || meters < 0) return formatFeet(0);
  const miles = metersToMiles(meters);
  if (miles < 0.1) return formatFeet(meters);
  if (miles < 10) return `${miles.toFixed(1)} mi`;
  return `${Math.round(miles)} mi`;
}

/** Route duration for Embark UI. */
export function formatEmbarkDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "0 min";
  const totalMin = Math.max(1, Math.round(seconds / 60));
  if (totalMin < 60) return `${totalMin} min`;
  const hours = Math.floor(totalMin / 60);
  const mins = totalMin % 60;
  if (mins === 0) return hours === 1 ? "1 hr" : `${hours} hr`;
  return `${hours} hr ${mins} min`;
}
