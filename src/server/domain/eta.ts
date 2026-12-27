/** ETA = prep time + distance-based travel time. */

export interface Point {
  lat: number;
  lng: number;
}

/** Straight-line distance underestimates real roads; 1.3 is a common urban detour factor. */
const ROAD_FACTOR = 1.3;
const RIDER_KMPH = 25;

export function haversineKm(a: Point, b: Point): number {
  const rad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

export function roadKm(from: Point, to: Point): number {
  return haversineKm(from, to) * ROAD_FACTOR;
}

export function travelMinutes(from: Point, to: Point): number {
  return Math.ceil((roadKm(from, to) / RIDER_KMPH) * 60);
}

/** Dishes are cooked in parallel, so an order takes as long as its slowest dish. */
export function etaMinutes(prepMinutes: readonly number[], from: Point, to: Point): number {
  return Math.max(0, ...prepMinutes) + travelMinutes(from, to);
}
