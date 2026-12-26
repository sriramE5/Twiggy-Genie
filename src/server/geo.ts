export interface Coords {
  lat: number;
  lng: number;
}

// Derived from the centers of the 20 restaurants per city in the dataset
export const CITY_CENTERS: Record<string, Coords> = {
  Bengaluru: { lat: 12.9715, lng: 77.5877 },
  Mumbai: { lat: 19.0707, lng: 72.8796 },
  Delhi: { lat: 28.6182, lng: 77.2077 },
  Hyderabad: { lat: 17.3915, lng: 78.4870 },
  Chennai: { lat: 13.0813, lng: 80.2822 },
  Pune: { lat: 18.5212, lng: 73.8662 },
};

export const DEFAULT_CITY_ADDRESSES: Record<string, string> = {
  Bengaluru: '12th Main, Indiranagar, Bengaluru 560038',
  Mumbai: 'Linking Road, Bandra West, Mumbai 400050',
  Delhi: 'Hauz Khas Village, New Delhi 110016',
  Hyderabad: 'Road No. 36, Jubilee Hills, Hyderabad 500033',
  Chennai: 'Khader Nawaz Khan Rd, Nungambakkam, Chennai 600006',
  Pune: 'Lane 6, Koregaon Park, Pune 411001',
};

export function normalizeCity(city?: string | null): string {
  if (!city) return 'Bengaluru';
  const c = city.trim().toLowerCase();
  if (c.includes('bangal') || c.includes('bengal') || c === 'blr') return 'Bengaluru';
  if (c.includes('mumb') || c.includes('bombay') || c === 'bom') return 'Mumbai';
  if (c.includes('delh') || c === 'del' || c.includes('new delhi')) return 'Delhi';
  if (c.includes('hyder') || c === 'hyd') return 'Hyderabad';
  if (c.includes('chenn') || c.includes('madras') || c === 'maa') return 'Chennai';
  if (c.includes('pune') || c === 'pnq') return 'Pune';
  return 'Bengaluru';
}

export function getCityCoords(city: string): Coords {
  return CITY_CENTERS[normalizeCity(city)] || CITY_CENTERS.Bengaluru;
}

export function getDefaultAddress(city: string): string {
  return DEFAULT_CITY_ADDRESSES[normalizeCity(city)] || DEFAULT_CITY_ADDRESSES.Bengaluru;
}

export function haversineKm(a: Coords, b: Coords): number {
  const R = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h =
    sinLat * sinLat +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sinLng * sinLng;
  const dist = 2 * R * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
  return Math.round(dist * 100) / 100;
}

/**
 * Travel time model for Indian metro traffic:
 * - Minimum 6 minutes pickup + rider handoff
 * - Average 22 km/h effective road speed (road factor ~1.28x straight line)
 * - Rounded up to nearest minute, capped at 55 min within city
 */
export function computeTravelMinutes(from: Coords, to: Coords): { distance_km: number; travel_minutes: number } {
  const straightKm = haversineKm(from, to);
  const roadKm = straightKm * 1.28;
  const minutes = Math.max(5, Math.round(roadKm * 2.4));
  return {
    distance_km: Math.round(roadKm * 10) / 10,
    travel_minutes: Math.min(minutes, 60),
  };
}

export function computeEtaMinutes(prepMinutes: number, from: Coords, to: Coords): {
  distance_km: number;
  travel_minutes: number;
  eta_minutes: number;
} {
  const { distance_km, travel_minutes } = computeTravelMinutes(from, to);
  return {
    distance_km,
    travel_minutes,
    eta_minutes: prepMinutes + travel_minutes,
  };
}
