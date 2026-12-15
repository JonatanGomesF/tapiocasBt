export type LatLng = {
  lat: number;
  lon: number;
};

export type ViaCepAddress = {
  cep: string;
  street: string;
  district: string;
  city: string;
  state: string;
};

const geocodeCache = new Map<string, LatLng | null>();
const viaCepCache = new Map<string, ViaCepAddress | null>();

export async function resolveCepAddress(cep: string): Promise<ViaCepAddress | null> {
  const cleaned = (cep || "").replace(/\D/g, "");
  if (cleaned.length !== 8) return null;

  if (viaCepCache.has(cleaned)) {
    return viaCepCache.get(cleaned) ?? null;
  }

  try {
    const response = await fetch(`https://viacep.com.br/ws/${cleaned}/json/`);
    if (!response.ok) return null;

    const data = await response.json();
    if (!data || data.erro) {
      viaCepCache.set(cleaned, null);
      return null;
    }

    const resolved: ViaCepAddress = {
      cep: cleaned,
      street: String(data.logradouro || "").trim(),
      district: String(data.bairro || "").trim(),
      city: String(data.localidade || "").trim(),
      state: String(data.uf || "").trim(),
    };
    viaCepCache.set(cleaned, resolved);
    return resolved;
  } catch {
    return null;
  }
}

export async function geocodeAddress(address: string): Promise<LatLng | null> {
  const cleanQuery = (address || "").trim();
  if (!cleanQuery) return null;

  if (geocodeCache.has(cleanQuery)) {
    return geocodeCache.get(cleanQuery) ?? null;
  }

  try {
    const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=br&q=${encodeURIComponent(cleanQuery)}`;
    const response = await fetch(url, {
      headers: {
        "Accept-Language": "pt-BR",
      },
    });

    if (!response.ok) return null;

    const data = await response.json();
    if (!Array.isArray(data) || data.length === 0) {
      geocodeCache.set(cleanQuery, null);
      return null;
    }

    const item = data[0];
    const lat = Number(item.lat);
    const lon = Number(item.lon);

    if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
      geocodeCache.set(cleanQuery, null);
      return null;
    }

    const coords = { lat, lon };
    geocodeCache.set(cleanQuery, coords);
    return coords;
  } catch {
    return null;
  }
}

export async function geocodeLocation(params: {
  cep?: string;
  street?: string;
  district?: string;
  city?: string;
  state?: string;
  fallbackAddress?: string;
}): Promise<LatLng | null> {
  const viaCep = params.cep ? await resolveCepAddress(params.cep) : null;

  const street = (params.street || viaCep?.street || "").trim();
  const district = (params.district || viaCep?.district || "").trim();
  const city = (params.city || viaCep?.city || "").trim();
  const state = (params.state || viaCep?.state || "").trim();

  const queries: string[] = [];

  if (street && city && state) {
    queries.push([street, district, city, state, "Brasil"].filter(Boolean).join(", "));
    queries.push([street, city, state, "Brasil"].filter(Boolean).join(", "));
  }

  if (district && city && state) {
    queries.push([district, city, state, "Brasil"].filter(Boolean).join(", "));
  }

  if (city && state) {
    queries.push([city, state, "Brasil"].filter(Boolean).join(", "));
  }

  if (params.fallbackAddress?.trim()) {
    queries.push(params.fallbackAddress.trim());
  }

  const uniqueQueries = Array.from(new Set(queries));
  for (const q of uniqueQueries) {
    const coords = await geocodeAddress(q);
    if (coords) return coords;
  }

  return null;
}

export function haversineDistanceKm(a: LatLng, b: LatLng): number {
  const toRadians = (value: number) => (value * Math.PI) / 180;
  const R = 6371;
  const dLat = toRadians(b.lat - a.lat);
  const dLon = toRadians(b.lon - a.lon);
  const lat1 = toRadians(a.lat);
  const lat2 = toRadians(b.lat);

  const sinLat = Math.sin(dLat / 2);
  const sinLon = Math.sin(dLon / 2);
  const haversine = sinLat * sinLat + sinLon * sinLon * Math.cos(lat1) * Math.cos(lat2);
  const distance = 2 * R * Math.asin(Math.min(1, Math.sqrt(haversine)));

  return distance;
}

export async function estimateDistanceKm(storeAddress: string, destinationAddress: string) {
  const origin = await geocodeAddress(storeAddress);
  const destination = await geocodeAddress(destinationAddress);
  if (!origin || !destination) return null;
  return haversineDistanceKm(origin, destination);
}
