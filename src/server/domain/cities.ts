/**
 * Delivery areas. A user picks an area, which gives us coordinates for the ETA
 * without a geocoding service. The first area of each city is the default.
 */
export const CITIES = ["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Chennai", "Pune"] as const;
export type City = (typeof CITIES)[number];

export interface Area {
  name: string;
  lat: number;
  lng: number;
}

export const AREAS: Record<City, readonly [Area, ...Area[]]> = {
  Bengaluru: [
    { name: "MG Road", lat: 12.9756, lng: 77.6068 },
    { name: "Indiranagar", lat: 12.9784, lng: 77.6408 },
    { name: "Koramangala", lat: 12.9352, lng: 77.6245 },
    { name: "Jayanagar", lat: 12.9308, lng: 77.5838 },
  ],
  Mumbai: [
    { name: "Bandra", lat: 19.0596, lng: 72.8295 },
    { name: "Kurla", lat: 19.0726, lng: 72.8845 },
    { name: "Dadar", lat: 19.0178, lng: 72.8478 },
    { name: "Andheri", lat: 19.1136, lng: 72.8697 },
  ],
  Delhi: [
    { name: "Connaught Place", lat: 28.6315, lng: 77.2167 },
    { name: "Karol Bagh", lat: 28.6519, lng: 77.1909 },
    { name: "Lajpat Nagar", lat: 28.5677, lng: 77.2433 },
    { name: "Civil Lines", lat: 28.6814, lng: 77.2226 },
  ],
  Hyderabad: [
    { name: "Abids", lat: 17.3898, lng: 78.4765 },
    { name: "Banjara Hills", lat: 17.4156, lng: 78.4347 },
    { name: "Secunderabad", lat: 17.4399, lng: 78.4983 },
    { name: "Charminar", lat: 17.3616, lng: 78.4747 },
  ],
  Chennai: [
    { name: "Egmore", lat: 13.0732, lng: 80.2609 },
    { name: "T Nagar", lat: 13.0418, lng: 80.2341 },
    { name: "Mylapore", lat: 13.0368, lng: 80.2676 },
    { name: "Anna Nagar", lat: 13.085, lng: 80.2101 },
  ],
  Pune: [
    { name: "Shivajinagar", lat: 18.5308, lng: 73.8475 },
    { name: "Koregaon Park", lat: 18.5362, lng: 73.8939 },
    { name: "Kothrud", lat: 18.5074, lng: 73.8077 },
    { name: "Hadapsar", lat: 18.5089, lng: 73.926 },
  ],
};

const ALIASES = new Map<string, City>(Object.entries({
  bangalore: "Bengaluru",
  bombay: "Mumbai",
  "new delhi": "Delhi",
  madras: "Chennai",
  poona: "Pune",
} as const));

/** Case-insensitive city lookup with the common older names. */
export function parseCity(raw: string): City | null {
  const key = raw.trim().toLowerCase();
  return CITIES.find((c) => c.toLowerCase() === key) ?? ALIASES.get(key) ?? null;
}

export function findArea(city: City, name: string): Area | null {
  const wanted = name.trim().toLowerCase();
  return AREAS[city].find((a) => a.name.toLowerCase() === wanted) ?? null;
}
