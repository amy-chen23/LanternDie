export type CommunityMapLocation = {
  latitude: number;
  longitude: number;
};

export const mapRadiusOptions = [1, 5, 10, 25] as const;
export type MapRadiusMiles = typeof mapRadiusOptions[number];

export type MapZoneLeader = {
  displayName: string;
  verifiedKills: number;
};

export type MapZoneSummary = {
  reportCount: number;
  locations: CommunityMapLocation[];
  leaders: MapZoneLeader[];
};

function parseCoordinate(value: unknown, min: number, max: number, label: string): number {
  const coordinate = typeof value === 'number'
    ? value
    : typeof value === 'string' && value.trim()
      ? Number(value)
      : Number.NaN;
  if (!Number.isFinite(coordinate) || coordinate < min || coordinate > max) {
    throw new Error(`Invalid ${label} in a community map location.`);
  }
  return coordinate;
}

export function parseCommunityMapLocations(data: unknown): CommunityMapLocation[] {
  if (!Array.isArray(data)) {
    throw new Error('Community map locations could not be read.');
  }

  return data.map(row => {
    if (row === null || typeof row !== 'object') {
      throw new Error('Community map locations could not be read.');
    }

    const location = row as Record<string, unknown>;
    return {
      latitude: parseCoordinate(location.latitude, -90, 90, 'latitude'),
      longitude: parseCoordinate(location.longitude, -180, 180, 'longitude'),
    };
  });
}

export function parseMapZoneSummary(data: unknown): MapZoneSummary {
  if (data === null || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error('Map zone summary could not be read.');
  }

  const summary = data as Record<string, unknown>;
  const reportCount = summary.report_count;
  if (typeof reportCount !== 'number' || !Number.isSafeInteger(reportCount) || reportCount < 0) {
    throw new Error('Map zone summary contained an invalid report count.');
  }

  const locations = parseCommunityMapLocations(summary.locations);
  if (locations.length !== reportCount) {
    throw new Error('Map zone summary report count did not match its locations.');
  }
  if (!Array.isArray(summary.leaders)) {
    throw new Error('Map zone summary contained invalid local leaders.');
  }

  const leaders = summary.leaders.map(row => {
    if (row === null || typeof row !== 'object') {
      throw new Error('Map zone summary contained an invalid local leader.');
    }

    const leader = row as Record<string, unknown>;
    if (typeof leader.display_name !== 'string' || !leader.display_name.trim()
      || typeof leader.verified_kills !== 'number'
      || !Number.isSafeInteger(leader.verified_kills) || leader.verified_kills < 1) {
      throw new Error('Map zone summary contained an invalid local leader.');
    }
    return { displayName: leader.display_name, verifiedKills: leader.verified_kills };
  });

  return { reportCount, locations, leaders };
}
