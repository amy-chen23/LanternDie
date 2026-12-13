import { test, expect, type Page } from '@playwright/test';
import { existsSync, readFileSync } from 'node:fs';

const env = existsSync('.env') ? readFileSync('.env', 'utf8') : '';
const api = (process.env.EXPO_PUBLIC_SUPABASE_URL ?? env.match(/^EXPO_PUBLIC_SUPABASE_URL=(.+)$/m)?.[1] ?? '').trim().replace(/^['"]|['"]$/g, '');
const owner = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const photo = 'tests/fixtures/browser-inference/above.jpg';

async function openApp(page: Page) {
  test.skip(!api, 'Requires the public API URL at build time; all API requests are mocked.');
  const user = { id: owner, aud: 'authenticated', role: 'authenticated', email: 'qa@example.invalid', user_metadata: { display_name: 'Navigation QA' }, app_metadata: {}, created_at: '2026-01-01T00:00:00Z' };
  const projectRef = new URL(api).hostname.split('.')[0];
  const payload = Buffer.from(JSON.stringify({ sub: owner, exp: 4102444800, role: 'authenticated' })).toString('base64url');
  await page.addInitScript(({ projectRef, user, payload }) => {
    localStorage.setItem(`sb-${projectRef}-auth-token`, JSON.stringify({ access_token: `eyJhbGciOiJIUzI1NiJ9.${payload}.fixture`, refresh_token: 'fixture-only', token_type: 'bearer', expires_at: 4102444800, expires_in: 3600, user }));
  }, { projectRef, user, payload });
  await page.route(`${api}/**`, route => route.fulfill({ contentType: 'application/json', body: JSON.stringify(route.request().url().endsWith('/auth/v1/user') ? user : route.request().url().endsWith('/rpc/get_my_badge_progress') ? { first_report: false, kill_streak: false, weekly_top_killer: false, monthly_top_killer: false, local_star: false, local_star_available: false, best_streak: 0 } : []) }));
  await page.goto('/');
  await expect(page.getByRole('tab', { name: 'Sightings', exact: true })).toHaveAttribute('aria-selected', 'true');
}

for (const width of [390, 1440]) {
  test(`navigation, web gutters and photo draft at ${width}px`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 844 });
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    await openApp(page);
    await expect(page.getByRole('tab', { name: 'Home', exact: true })).toHaveCount(0);
    const profile = page.getByRole('tab', { name: 'My Profile', exact: true });
    await expect(profile).toBeVisible();
    const sightings = page.getByRole('tab', { name: 'Sightings', exact: true });
    const leaderboard = page.getByRole('tab', { name: 'Leaderboard', exact: true });
    const add = page.getByRole('button', { name: 'Add a photo', exact: true });
    const nav = sightings.locator('../..');
    const bounds = await nav.boundingBox();
    expect(bounds!.width).toBe(Math.min(width, 760));
    expect(bounds!.x).toBe((width - bounds!.width) / 2);
    const plus = await add.boundingBox();
    expect(plus!.x + plus!.width / 2).toBeCloseTo(width / 2, 1);
    expect(plus!.height).toBeGreaterThanOrEqual(44);
    await leaderboard.click();
    await expect(page.getByText('YOUR CURRENT STREAK', { exact: true })).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath('leaderboard.png') });
    await expect(page.getByRole('button', { name: 'Open profile' })).toHaveCount(0);
    await profile.click();
    await expect(page.getByText('YOUR PROGRESS', { exact: true })).toBeVisible();
    await expect(profile).toHaveAttribute('aria-selected', 'true');
    await expect(sightings).toHaveAttribute('aria-selected', 'false');
    await expect(leaderboard).toHaveAttribute('aria-selected', 'false');
    await sightings.click();
    const canceledPicker = page.waitForEvent('filechooser');
    await add.click();
    await canceledPicker;
    await page.getByTestId('file-input').evaluate(input => input.dispatchEvent(new Event('cancel')));
    await expect(page.getByRole('dialog', { name: 'Log a lanternfly' })).toHaveCount(0);
    const picker = page.waitForEvent('filechooser');
    await add.click();
    await (await picker).setFiles(photo);
    const dialog = page.getByRole('dialog', { name: 'Log a lanternfly' });
    await expect(dialog).toBeVisible();
    await dialog.getByRole('textbox', { name: 'Report caption' }).fill('Draft caption');
    const replacement = page.waitForEvent('filechooser');
    await dialog.getByRole('button', { name: /Choose another photo/ }).click();
    await (await replacement).setFiles(photo);
    await expect(dialog.getByRole('textbox', { name: 'Report caption' })).toHaveValue('Draft caption');
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    const fresh = page.waitForEvent('filechooser');
    await add.click();
    await (await fresh).setFiles(photo);
    await expect(dialog.getByRole('textbox', { name: 'Report caption' })).toHaveValue('');
    await dialog.getByRole('button', { name: 'Cancel report upload' }).click();
    await expect(dialog).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    expect(errors).toEqual([]);
  });
}

test('upload errors retain the draft, and a successful retry celebrates and opens My Post', async ({ page }, testInfo) => {
  await page.context().grantPermissions(['geolocation'], { origin: 'http://127.0.0.1:4173' });
  await page.context().setGeolocation({ latitude: 37.5017, longitude: -122.254, accuracy: 18 });
  await openApp(page);
  let uploads = 0;
  let releaseUpload: () => void = () => {};
  const pending = new Promise<void>(resolve => { releaseUpload = resolve; });
  await page.route(`${api}/storage/v1/object/report-photos/**`, async route => {
    uploads++;
    if (uploads === 1) return route.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ statusCode: '400', error: 'Upload failed', message: 'Please retry this upload' }) });
    await pending;
    return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ Key: 'fixture.jpg' }) });
  });
  const submittedLocations: Record<string, unknown>[] = [];
  await page.route(`${api}/rest/v1/reports?**`, route => route.fulfill({
    contentType: 'application/json',
    body: JSON.stringify(submittedLocations.length ? [{
      id: '11111111-1111-1111-1111-111111111111', user_id: owner,
      created_at: '2026-12-08T00:00:00Z', photo_path: 'fixture.jpg', observed_on: '2026-12-08',
      caption: 'Keep my draft', visibility: 'private', workflow_status: 'pending',
      upvotes: 0, downvotes: 0, insects_ready: false,
    }] : []),
  }));
  await page.route(`${api}/rest/v1/rpc/submit_report_with_approximate_location`, route => {
    submittedLocations.push(route.request().postDataJSON());
    return route.fulfill({ contentType: 'application/json', body: JSON.stringify('11111111-1111-1111-1111-111111111111') });
  });
  const picker = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Add a photo', exact: true }).click();
  await (await picker).setFiles(photo);
  const dialog = page.getByRole('dialog', { name: 'Log a lanternfly' });
  const approximateSharingSwitch = dialog.getByRole('switch', { name: 'Share approximate location on the community map' });
  await expect(approximateSharingSwitch).not.toBeChecked();
  await approximateSharingSwitch.click();
  await expect(approximateSharingSwitch).toBeChecked();
  await expect(page.getByTitle('Approximate public map pin preview')).toBeVisible();
  await expect(page.getByText(/rounded location will be shared/)).toBeVisible();
  await dialog.getByRole('textbox', { name: 'Report caption' }).fill('Keep my draft');
  await dialog.getByRole('button', { name: 'Submit report' }).click();
  await expect(dialog.getByRole('alert')).toContainText('Please retry this upload');
  await expect(page.getByRole('dialog', { name: 'Photo uploaded successfully' })).toHaveCount(0);
  await expect(dialog.getByRole('textbox', { name: 'Report caption' })).toHaveValue('Keep my draft');
  await dialog.getByRole('button', { name: 'Submit report' }).click();
  await expect.poll(() => uploads).toBe(2);
  await expect(dialog.getByRole('button', { name: 'Cancel report upload' })).toBeDisabled();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeVisible();
  releaseUpload();
  await expect(dialog).toHaveCount(0);
  const success = page.getByRole('dialog', { name: 'Photo uploaded successfully' });
  await expect(success).toBeVisible();
  await expect(success.getByText("You've successfully uploaded your photo!")).toBeVisible();
  const uploadedPhoto = success.getByRole('img', { name: 'Your uploaded photo' });
  await expect(uploadedPhoto).toBeVisible();
  await expect.poll(() => uploadedPhoto.evaluate(image => (image as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  const confetti = page.getByTestId('upload-confetti');
  await expect(confetti).toBeAttached();
  await expect.poll(() => confetti.locator(':scope > div').first().evaluate(piece => piece.getBoundingClientRect().top)).toBeGreaterThan(100);
  await page.screenshot({ path: testInfo.outputPath('upload-confetti.png') });
  await success.getByRole('button', { name: 'See My Post' }).click();
  await expect(success).toHaveCount(0);
  await expect(page.getByRole('tab', { name: 'My submissions', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByTestId('sighting-11111111-1111-1111-1111-111111111111')).toBeVisible();
  const submittedLocation = submittedLocations[submittedLocations.length - 1];
  expect(submittedLocation).toMatchObject({
    p_latitude: 37.5,
    p_longitude: -122.25,
    p_share_approximate: true,
  });
  expect(uploads).toBe(2);
});

test('manual location is saved as a tag and becomes a rounded pin only with sharing enabled', async ({ page }) => {
  await openApp(page);
  const geocodingQueries: string[] = [];
  await page.route(/^https:\/\/nominatim\.openstreetmap\.org\/search\?/, route => {
    geocodingQueries.push(new URL(route.request().url()).searchParams.get('q') ?? '');
    return route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify([{ lat: '40.4415', lon: '-79.9876', display_name: 'Schenley Park, Pittsburgh, PA' }]),
    });
  });
  await page.route(`${api}/storage/v1/object/report-photos/**`, route =>
    route.fulfill({ contentType: 'application/json', body: JSON.stringify({ Key: 'fixture.jpg' }) }));
  const submittedLocations: Record<string, unknown>[] = [];
  await page.route(`${api}/rest/v1/rpc/submit_report_with_approximate_location`, route => {
    submittedLocations.push(route.request().postDataJSON());
    return route.fulfill({ contentType: 'application/json', body: JSON.stringify('33333333-3333-3333-3333-333333333333') });
  });

  const picker = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Add a photo', exact: true }).click();
  await (await picker).setFiles(photo);
  const dialog = page.getByRole('dialog', { name: 'Log a lanternfly' });
  const locationTag = dialog.getByRole('textbox', { name: 'Manual location' });
  await locationTag.fill('Schenley Park, Pittsburgh, PA');
  const shareSwitch = dialog.getByRole('switch', { name: 'Share approximate location on the community map' });
  await expect(shareSwitch).not.toBeChecked();
  await dialog.getByRole('button', { name: 'Find manual location' }).click();
  await expect(dialog.getByText(/Address found/)).toBeVisible();
  await expect(shareSwitch).not.toBeChecked();
  await shareSwitch.click();
  await expect(shareSwitch).toBeChecked();
  await expect(page.getByTitle('Approximate public map pin preview')).toBeVisible();
  await dialog.getByRole('button', { name: 'Submit report' }).click();
  await expect(page.getByRole('dialog', { name: 'Photo uploaded successfully' })).toBeVisible();

  expect(geocodingQueries).toEqual(['Schenley Park, Pittsburgh, PA']);
  expect(submittedLocations).toHaveLength(1);
  expect(submittedLocations[0]).toMatchObject({
    p_place_name: 'Schenley Park, Pittsburgh, PA',
    p_latitude: 40.44,
    p_longitude: -79.99,
    p_share_approximate: true,
  });
});

for (const dismiss of ['close button', 'Escape'] as const) {
test(`a report without a map pin celebrates and dismisses with ${dismiss}`, async ({ page }, testInfo) => {
  await page.setViewportSize({ width: dismiss === 'close button' ? 390 : 1440, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openApp(page);
  const submittedLocations: Record<string, unknown>[] = [];
  await page.route(`${api}/storage/v1/object/report-photos/**`, route =>
    route.fulfill({ contentType: 'application/json', body: JSON.stringify({ Key: 'fixture.jpg' }) }));
  await page.route(`${api}/rest/v1/rpc/submit_report_with_approximate_location`, route => {
    submittedLocations.push(route.request().postDataJSON());
    return route.fulfill({ contentType: 'application/json', body: JSON.stringify('22222222-2222-2222-2222-222222222222') });
  });
  const picker = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Add a photo', exact: true }).click();
  await (await picker).setFiles(photo);
  const dialog = page.getByRole('dialog', { name: 'Log a lanternfly' });
  await dialog.getByRole('textbox', { name: 'Manual location' }).fill('Pittsburgh, PA');
  await expect(dialog.getByRole('switch', { name: 'Share approximate location on the community map' })).not.toBeChecked();
  await dialog.getByRole('button', { name: 'Submit report' }).click();
  await expect(dialog).toHaveCount(0);
  const submittedLocation = submittedLocations[submittedLocations.length - 1];
  const success = page.getByRole('dialog', { name: 'Photo uploaded successfully' });
  await expect(success).toBeVisible();
  await expect(success.getByRole('button', { name: 'See My Post' })).toBeVisible();
  await expect(page.getByTestId('upload-confetti')).toHaveCount(0);
  // Let the modal's fade finish before capturing its final appearance.
  await page.waitForTimeout(400);
  await page.screenshot({ path: testInfo.outputPath('upload-success.png') });
  if (dismiss === 'Escape') await page.keyboard.press('Escape');
  else await success.getByRole('button', { name: 'Close upload success popup' }).click();
  await expect(success).toHaveCount(0);
  expect(submittedLocation).toMatchObject({
    p_place_name: 'Pittsburgh, PA',
    p_share_approximate: false,
    p_latitude: null,
    p_longitude: null,
  });
});

}
