export const COLOMBIA_BOUNDS = {
  MAX_LAT: 13.0,
  MIN_LAT: -4.5,
  MIN_LON: -79.5,
  MAX_LON: -66.5,
} as const;

export interface GeoPoint {
  lat: number;
  lon: number;
}

export interface ProjectedPoint {
  x: number;
  y: number;
}

export const CIUDADES_COLOMBIA: Record<string, GeoPoint> = {
  Bogotá: { lat: 4.6097, lon: -74.0817 },
  Medellín: { lat: 6.2442, lon: -75.5812 },
  Cali: { lat: 3.4516, lon: -76.5320 },
  Barranquilla: { lat: 10.9685, lon: -74.7813 },
  Cartagena: { lat: 10.3910, lon: -75.4794 },
  Bucaramanga: { lat: 7.1193, lon: -73.1227 },
  Montería: { lat: 8.7479, lon: -75.8814 },
  Valledupar: { lat: 10.4631, lon: -73.2532 },
};

// Silueta low-poly en sentido horario desde Punta Gallinas: Caribe, Panamá, Pacífico, Ecuador, Perú, Brasil y Venezuela.
export const COLOMBIA_BORDERS: readonly GeoPoint[] = [
  { lat: 12.4, lon: -71.6 },
  { lat: 11.2, lon: -72.6 },
  { lat: 11.1, lon: -74.2 },
  { lat: 10.9, lon: -75 },
  { lat: 9.5, lon: -75.8 },
  { lat: 8.6, lon: -77.3 },
  { lat: 8.3, lon: -77.1 },
  { lat: 7, lon: -77.8 },
  { lat: 5.5, lon: -77.4 },
  { lat: 4, lon: -77.5 },
  { lat: 2.5, lon: -78.2 },
  { lat: 1.6, lon: -79 },
  { lat: 1, lon: -78.8 },
  { lat: 0.5, lon: -77.9 },
  { lat: -0.2, lon: -77.3 },
  { lat: -2, lon: -74.5 },
  { lat: -4.2, lon: -70 },
  { lat: -3, lon: -69.8 },
  { lat: 0.5, lon: -70 },
  { lat: 1.5, lon: -69 },
  { lat: 1.5, lon: -67.5 },
  { lat: 3.5, lon: -67.5 },
  { lat: 5, lon: -67.8 },
  { lat: 6.2, lon: -67.5 },
  { lat: 7, lon: -71.5 },
  { lat: 8.5, lon: -72.5 },
  { lat: 9.3, lon: -73.2 },
  { lat: 10.5, lon: -72.8 },
  { lat: 11.8, lon: -71.3 },
  { lat: 12.4, lon: -71.6 },
];

function normalizeCityName(nombre: string): string {
  return nombre
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();
}

const NORMALIZED_CITY_INDEX = new Map<string, GeoPoint>(
  Object.entries(CIUDADES_COLOMBIA).map(([name, coords]) => [
    normalizeCityName(name),
    coords,
  ]),
);

export function projectCoordinates(lat: number, lon: number): ProjectedPoint {
  const { MAX_LAT, MIN_LAT, MIN_LON, MAX_LON } = COLOMBIA_BOUNDS;
  return {
    x: ((lon - MIN_LON) / (MAX_LON - MIN_LON)) * 100,
    y: ((MAX_LAT - lat) / (MAX_LAT - MIN_LAT)) * 100,
  };
}

export function findCityCoords(nombre: string): GeoPoint | null {
  return NORMALIZED_CITY_INDEX.get(normalizeCityName(nombre)) ?? null;
}

export function interpolateProjected(
  origen: ProjectedPoint,
  destino: ProjectedPoint,
  progress: number,
): ProjectedPoint {
  const t = Math.max(0, Math.min(1, progress));
  return {
    x: origen.x + (destino.x - origen.x) * t,
    y: origen.y + (destino.y - origen.y) * t,
  };
}
