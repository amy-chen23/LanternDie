import test from 'node:test';
import assert from 'node:assert/strict';
import { searchMapLocation } from '../lib/map-location-search.ts';
import { communityMapHtml } from '../lib/community-map-html.ts';

test('searches Nominatim with an encoded query and returns its first location', async () => {
  let requestedUrl;
  const result = await searchMapLocation('Pittsburgh, PA', async (url) => {
    requestedUrl = url;
    return new Response(JSON.stringify([{
      lat: '40.4406',
      lon: '-79.9959',
      display_name: 'Pittsburgh, Allegheny County, Pennsylvania, United States',
    }]), { status: 200 });
  });

  assert.match(requestedUrl, /q=Pittsburgh%2C%20PA/);
  assert.deepEqual(result, {
    latitude: 40.4406,
    longitude: -79.9959,
    label: 'Pittsburgh, Allegheny County, Pennsylvania, United States',
  });
});

test('returns null for an empty query or no matching locations', async () => {
  assert.equal(await searchMapLocation('  ', async () => {
    throw new Error('Should not fetch an empty query');
  }), null);
  assert.equal(await searchMapLocation('Nowhere', async () => new Response('[]', { status: 200 })), null);
});

test('surfaces HTTP and invalid-coordinate responses', async () => {
  await assert.rejects(
    searchMapLocation('Pittsburgh', async () => new Response('', { status: 503 })),
    /HTTP 503/,
  );
  await assert.rejects(
    searchMapLocation('Pittsburgh', async () => new Response(JSON.stringify([{ lat: '91', lon: '0' }]), { status: 200 })),
    /invalid coordinates/,
  );
});

test('keeps the searched center separate from user location and fits the selected radius', () => {
  const html = communityMapHtml(
    { latitude: 40.4406, longitude: -79.9959 },
    [{ latitude: 40.45, longitude: -80.01 }],
    { latitude: 38.03, longitude: -78.48 },
    5,
  );
  const match = html.match(/const mapData = (.+);/);

  assert.ok(match);
  assert.deepEqual(JSON.parse(match[1]), {
    center: [40.4406, -79.9959],
    userLocation: [38.03, -78.48],
    communityPins: [[40.45, -80.01]],
    radiusMiles: 5,
  });
  assert.match(html, /map\.fitBounds\(radiusCircle\.getBounds\(\)/);
  assert.match(html, /mapData\.radiusMiles \* 1609\.344/);
});
