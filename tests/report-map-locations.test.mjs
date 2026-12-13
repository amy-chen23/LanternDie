import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCommunityMapLocations, parseMapZoneSummary } from '../lib/map-zone-summary.ts';

test('converts Supabase numeric coordinates into validated map points', () => {
  assert.deepEqual(parseCommunityMapLocations([
    { latitude: '37.78', longitude: -122.41 },
  ]), [{ latitude: 37.78, longitude: -122.41 }]);
});

test('returns no points for an empty community map', () => {
  assert.deepEqual(parseCommunityMapLocations([]), []);
});

test('rejects malformed or out-of-range map points', () => {
  assert.throws(() => parseCommunityMapLocations(null), /could not be read/);
  assert.throws(() => parseCommunityMapLocations([{ latitude: 91, longitude: 0 }]), /Invalid latitude/);
  assert.throws(() => parseCommunityMapLocations([{ latitude: 0, longitude: 'NaN' }]), /Invalid longitude/);
});

test('parses a zone count, its map pins, and tied local leaders', () => {
  assert.deepEqual(parseMapZoneSummary({
    report_count: 2,
    locations: [
      { latitude: '37.78', longitude: -122.41 },
      { latitude: 37.79, longitude: '-122.42' },
    ],
    leaders: [
      { display_name: 'Maya Chen', verified_kills: 8 },
      { display_name: 'Jordan Lee', verified_kills: 8 },
    ],
  }), {
    reportCount: 2,
    locations: [
      { latitude: 37.78, longitude: -122.41 },
      { latitude: 37.79, longitude: -122.42 },
    ],
    leaders: [
      { displayName: 'Maya Chen', verifiedKills: 8 },
      { displayName: 'Jordan Lee', verifiedKills: 8 },
    ],
  });
});

test('rejects inconsistent zone counts and invalid local leaders', () => {
  assert.throws(() => parseMapZoneSummary({
    report_count: 2,
    locations: [{ latitude: 37.78, longitude: -122.41 }],
    leaders: [],
  }), /did not match/);
  assert.throws(() => parseMapZoneSummary({
    report_count: 0,
    locations: [],
    leaders: [{ display_name: '', verified_kills: 1 }],
  }), /invalid local leader/);
});
