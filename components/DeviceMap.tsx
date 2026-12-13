import type { CSSProperties } from 'react';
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
    <iframe
      key={recenterKey}
      title={title}
      srcDoc={communityMapHtml(coordinate, communityLocations, userCoordinate, radiusMiles)}
      allowFullScreen
      style={styles.frame}
    />
  );
}

const styles: { frame: CSSProperties } = {
  frame: { width: '100%', height: '100%', border: 0, display: 'block' },
};
