/**
 * Google encoded polyline → lat/lng points (in-repo; no dependency).
 * Algorithm: https://developers.google.com/maps/documentation/utilities/polylinealgorithm
 */

export type PolylinePoint = { latitude: number; longitude: number };

/** Decode a Google-encoded polyline into MapView coordinates. */
export function decodePolyline(encoded: string): PolylinePoint[] {
  const points: PolylinePoint[] = [];
  let index = 0;
  let lat = 0;
  let lng = 0;

  while (index < encoded.length) {
    const latResult = decodeChunk(encoded, index);
    index = latResult.next;
    lat += latResult.value;

    if (index >= encoded.length) break;

    const lngResult = decodeChunk(encoded, index);
    index = lngResult.next;
    lng += lngResult.value;

    points.push({
      latitude: lat / 1e5,
      longitude: lng / 1e5,
    });
  }

  return points;
}

function decodeChunk(
  encoded: string,
  start: number,
): { value: number; next: number } {
  let result = 0;
  let shift = 0;
  let index = start;
  let byte: number;
  do {
    byte = encoded.charCodeAt(index++) - 63;
    result |= (byte & 0x1f) << shift;
    shift += 5;
  } while (byte >= 0x20 && index < encoded.length);
  const value = result & 1 ? ~(result >> 1) : result >> 1;
  return { value, next: index };
}
