import type { DeviceCoordinates } from '../hooks/useDeviceLocation';

export type MapLocationSearchResult = DeviceCoordinates & {
  label: string;
};

export async function searchMapLocation(
  query: string,
  fetcher: typeof fetch = fetch,
): Promise<MapLocationSearchResult | null> {
  const trimmedQuery = query.trim();
  if (!trimmedQuery) return null;

  const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&q=${encodeURIComponent(trimmedQuery)}`;
  const response = await fetcher(url, { headers: { Accept: 'application/json' } });
  if (!response.ok) {
    throw new Error(`Location search failed (HTTP ${response.status}).`);
  }

  const data: unknown = await response.json();
  if (!Array.isArray(data)) {
    throw new Error('Location search returned an unexpected response.');
  }
  if (data.length === 0) return null;

  const first = data[0];
  if (first === null || typeof first !== 'object') {
    throw new Error('Location search returned an unexpected response.');
  }

  const result = first as Record<string, unknown>;
  const latitude = Number(result.lat);
  const longitude = Number(result.lon);
  if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90
    || !Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
    throw new Error('Location search returned invalid coordinates.');
  }

  return {
    latitude,
    longitude,
    label: typeof result.display_name === 'string' && result.display_name.trim()
      ? result.display_name
      : trimmedQuery,
  };
}
