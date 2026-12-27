/** Puts places of one city on a flat drawing that is true to scale. */
import type { Point } from "@/server/domain/eta";

const KM_PER_DEGREE = 111.19;
/** Not closer than this, so that a short ride still shows some of the city around it. */
const MAX_PIXELS_PER_KM = 36;
const GRID_KM = [1, 2, 5, 10, 20];
const MIN_SQUARE = 24;

/** The closest view of `width` × `height` that shows both places with a margin around them. */
export function mapView(from: Point, to: Point, width: number, height: number, margin: number) {
  const middle = { lat: (from.lat + to.lat) / 2, lng: (from.lng + to.lng) / 2 };
  // Degrees of longitude get shorter away from the equator. Over one city the earth is flat enough for this.
  const shrink = Math.cos((middle.lat * Math.PI) / 180);
  const east = (p: Point) => (p.lng - middle.lng) * KM_PER_DEGREE * shrink;
  const north = (p: Point) => (p.lat - middle.lat) * KM_PER_DEGREE;
  const scale = Math.min(
    MAX_PIXELS_PER_KM,
    (width - 2 * margin) / Math.abs(east(from) - east(to)),
    (height - 2 * margin) / Math.abs(north(from) - north(to)),
  );
  const squareKm = GRID_KM.find((km) => km * scale >= MIN_SQUARE) ?? GRID_KM.at(-1)!;
  return {
    squareKm,
    square: squareKm * scale,
    place: (p: Point) => ({ x: width / 2 + east(p) * scale, y: height / 2 - north(p) * scale }),
  };
}
