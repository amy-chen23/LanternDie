import { test, expect, type BrowserContext, type Page } from '@playwright/test';
import { existsSync, readFileSync } from 'node:fs';

const env = existsSync('.env') ? readFileSync('.env', 'utf8') : '';
const api = (process.env.EXPO_PUBLIC_SUPABASE_URL ?? env.match(/^EXPO_PUBLIC_SUPABASE_URL=(.+)$/m)?.[1] ?? '')
  .trim().replace(/^['"]|['"]$/g, '');
const userId = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const user = {
  id: userId, aud: 'authenticated', role: 'authenticated', email: 'map-qa@example.invalid',
  user_metadata: { display_name: 'Map QA' }, app_metadata: {}, created_at: '2026-01-01T00:00:00Z',
};

async function openApp(
  page: Page,
  context: BrowserContext,
  mapLocations: Array<{ latitude: number; longitude: number }> = [],
): Promise<(locations: Array<{ latitude: number; longitude: number }>) => void> {
  let currentMapLocations = mapLocations;
  if (api) {
    const projectRef = new URL(api).hostname.split('.')[0];
    const payload = Buffer.from(JSON.stringify({ sub: userId, exp: 4102444800, role: 'authenticated' })).toString('base64url');
    await page.addInitScript(({ projectRef, user, payload }) => {
      localStorage.setItem(`sb-${projectRef}-auth-token`, JSON.stringify({
        access_token: `eyJhbGciOiJIUzI1NiJ9.${payload}.fixture`,
        refresh_token: 'fixture-only',
        token_type: 'bearer',
        expires_at: 4102444800,
        expires_in: 3600,
        user,
      }));
    }, { projectRef, user, payload });
    await page.route(`${api}/**`, route => {
      const requestUrl = route.request().url();
      const response = requestUrl.endsWith('/auth/v1/user') ? user
        : requestUrl.includes('/rest/v1/rpc/get_map_zone_summary') ? {
          report_count: currentMapLocations.length,
          locations: currentMapLocations,
          leaders: currentMapLocations.length ? [{ display_name: 'Maya Chen', verified_kills: 8 }] : [],
        }
          : [];
      return route.fulfill({ contentType: 'application/json', body: JSON.stringify(response) });
    });
    await page.goto('/');
  } else {
    await page.goto('/');
    await page.getByText('Preview the app', { exact: true }).click();
  }
  await expect(page.getByRole('tab', { name: 'Sightings', exact: true })).toBeVisible();
  return locations => { currentMapLocations = locations; };
}

test('Map follows Sightings and centers/recenters the web map from device location', async ({ page, context }) => {
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude: 37.7749, longitude: -122.4194 });
  await openApp(page, context);

  const tabs = page.getByRole('tab');
  const mainTabLabels = await tabs.evaluateAll(items => items
    .map(item => item.getAttribute('aria-label'))
    .filter(label => ['Sightings', 'Map', 'Leaderboard', 'My Profile'].includes(label ?? '')));
  expect(mainTabLabels).toEqual(['Sightings', 'Map', 'Leaderboard', 'My Profile']);

  const mapTab = page.getByRole('tab', { name: 'Map', exact: true });
  await mapTab.click();
  await expect(mapTab).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('textbox', { name: 'Search map location' })).toBeVisible();
  const map = page.getByTitle('Map centered on your location');
  await expect(map).toBeVisible();
  await expect(map).toHaveAttribute('srcdoc', /"center":\[37\.7749,-122\.4194\]/);
  await expect(map).toHaveAttribute('srcdoc', /"radiusMiles":5/);
  await page.getByRole('button', { name: '1 mile radius' }).click();
  await expect(map).toHaveAttribute('srcdoc', /"radiusMiles":1/);

  const originalMap = await map.elementHandle();
  if (!originalMap) throw new Error('The map frame did not render.');
  await page.getByRole('button', { name: 'Recenter map' }).click();
  await expect.poll(() => originalMap.evaluate(frame => frame.isConnected)).toBe(false);
  await expect(map).toHaveAttribute('srcdoc', /"center":\[37\.7749,-122\.4194\]/);
});

test('Map renders opted-in approximate community locations as separate pins', async ({ page, context }) => {
  test.skip(!api, 'Supabase is not configured for the browser test.');
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude: 37.7749, longitude: -122.4194 });
  await openApp(page, context, [{ latitude: 37.78, longitude: -122.41 }]);

  const mapTab = page.getByRole('tab', { name: 'Map', exact: true });
  await mapTab.click();
  const map = page.getByTitle('Map centered on your location');
  await expect(map).toHaveAttribute('srcdoc', /"communityPins":\[\[37\.78,-122\.41\]\]/);
  await expect(page.getByText('1 within 5 miles', { exact: true })).toBeVisible();
  await expect(page.getByText('Maya Chen · 8 verified kills', { exact: true })).toBeVisible();
  const mapContent = page.frameLocator('iframe[title="Map centered on your location"]');
  await expect(mapContent.locator('#map')).toHaveAttribute('data-community-pin-count', '1');
  await expect(mapContent.locator('#map')).toHaveAttribute('data-radius-miles', '5');
  await expect(mapContent.locator('canvas.leaflet-zoom-animated')).toBeVisible();
});

test('Map refreshes area counts and Local Star while open', async ({ page, context }) => {
  test.skip(!api, 'Supabase is not configured for the browser test.');
  await page.clock.install({ time: new Date() });
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude: 37.7749, longitude: -122.4194 });
  const setMapLocations = await openApp(page, context, [{ latitude: 37.78, longitude: -122.41 }]);

  await page.getByRole('tab', { name: 'Map', exact: true }).click();
  await expect(page.getByText('1 within 5 miles', { exact: true })).toBeVisible();
  setMapLocations([
    { latitude: 37.78, longitude: -122.41 },
    { latitude: 37.76, longitude: -122.42 },
  ]);
  await page.clock.fastForward(60_000);

  await expect(page.getByText('2 within 5 miles', { exact: true })).toBeVisible();
  await expect(page.getByText('Maya Chen · 8 verified kills', { exact: true })).toBeVisible();
});

test('Map explains when location permission is denied and offers a retry', async ({ page, context }) => {
  await context.grantPermissions([]);
  await openApp(page, context);

  await page.getByRole('tab', { name: 'Map', exact: true }).click();
  await expect(page.getByText(/Location permission is off/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Try location again' })).toBeVisible();
  await expect(page.getByTitle('Map centered on your location')).toHaveCount(0);
});

test('Map explains when the device cannot provide a location fix', async ({ page, context }) => {
  await context.grantPermissions(['geolocation']);
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: {
        getCurrentPosition(
          _success: PositionCallback,
          failure: PositionErrorCallback | null,
        ) {
          failure?.({
            code: 2,
            message: 'No position is available.',
            PERMISSION_DENIED: 1,
            POSITION_UNAVAILABLE: 2,
            TIMEOUT: 3,
          } as GeolocationPositionError);
        },
        watchPosition() { return 1; },
        clearWatch() {},
      },
    });
  });
  await openApp(page, context);

  await page.getByRole('tab', { name: 'Map', exact: true }).click();
  await expect(page.getByText(/Location unavailable/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Try location again' })).toBeVisible();
  await expect(page.getByTitle('Map centered on your location')).toHaveCount(0);
});
