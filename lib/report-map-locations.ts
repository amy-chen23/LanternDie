import { supabase } from './supabase';
import { parseMapZoneSummary } from './map-zone-summary';
import type { DeviceCoordinates } from '../hooks/useDeviceLocation';
import type { MapRadiusMiles, MapZoneSummary } from './map-zone-summary';

export { mapRadiusOptions } from './map-zone-summary';
export type { MapRadiusMiles, MapZoneSummary } from './map-zone-summary';

export async function loadMapZoneSummary(
  center: DeviceCoordinates,
  radiusMiles: MapRadiusMiles,
): Promise<MapZoneSummary> {
  if (!supabase) throw new Error('Supabase is not configured.');

  const { data, error } = await supabase.rpc('get_map_zone_summary', {
    p_latitude: center.latitude,
    p_longitude: center.longitude,
    p_radius_miles: radiusMiles,
  });
  if (error) throw error;
  return parseMapZoneSummary(data);
}
