import { WebView } from 'react-native-webview';
import type { DeviceCoordinates } from '../hooks/useDeviceLocation';
import type { CommunityMapLocation } from '../lib/community-map-locations';
import { communityMapHtml } from '../lib/community-map-html';

export function DeviceMap({
  coordinate,
  userCoordinate,
  recenterKey,
  communityLocations = [],
  radiusMiles,
  title = 'Map centered on your location',
}: {
  coordinate: DeviceCoordinates;
  userCoordinate?: DeviceCoordinates;
  recenterKey: string | number;
  communityLocations?: readonly CommunityMapLocation[];
  radiusMiles?: number;
  title?: string;
}) {
  return (
    <WebView
      key={recenterKey}
      accessibilityLabel={title}
      source={{ html: communityMapHtml(coordinate, communityLocations, userCoordinate, radiusMiles), baseUrl: 'https://www.openstreetmap.org' }}
      style={{ flex: 1 }}
    />
  );
}
