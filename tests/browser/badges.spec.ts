import { test, expect, type Page } from '@playwright/test';
import { existsSync, readFileSync } from 'node:fs';
const env = existsSync('.env') ? readFileSync('.env', 'utf8') : '';
const api = (process.env.EXPO_PUBLIC_SUPABASE_URL ?? env.match(/^EXPO_PUBLIC_SUPABASE_URL=(.+)$/m)?.[1] ?? '').trim().replace(/^['"]|['"]$/g, '');
const owner = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';

async function setup(page: Page) {
  test.skip(!api, 'Requires public config; every API request is mocked.');
  const user = { id: owner, aud: 'authenticated', role: 'authenticated', email: 'badges@example.invalid', user_metadata: { display_name: 'Badge QA' }, app_metadata: {}, created_at: '2026-01-01T00:00:00Z' };
  const projectRef = new URL(api).hostname.split('.')[0];
  const payload = Buffer.from(JSON.stringify({ sub: owner, exp: 4102444800, role: 'authenticated' })).toString('base64url');
  await page.addInitScript(({ projectRef, user, payload }) => localStorage.setItem(`sb-${projectRef}-auth-token`, JSON.stringify({ access_token: `eyJhbGciOiJIUzI1NiJ9.${payload}.fixture`, refresh_token: 'fixture', token_type: 'bearer', expires_at: 4102444800, expires_in: 3600, user })), { projectRef, user, payload });
  const state = { fail: false, reads: 0, progress: { first_report: false, kill_streak: false, weekly_top_killer: false, monthly_top_killer: false, local_star: false, local_star_available: false, best_streak: 0 } };
  await page.route(`${api}/**`, route => {
    const req = route.request(), url = new URL(req.url()), name = url.pathname.split('/').at(-1);
    const json = (value: unknown) => route.fulfill({ contentType: 'application/json', body: JSON.stringify(value) });
    if (url.pathname.endsWith('/auth/v1/user')) return json(user);
    if (name === 'get_profile_field_points') return json(0);
    if (name === 'get_my_badge_progress') {
      state.reads++;
      expect(typeof req.postDataJSON().p_timezone).toBe('string');
      expect(Object.keys(req.postDataJSON())).toEqual(['p_timezone']);
      return state.fail ? route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ message: 'Temporary failure' }) }) : json(state.progress);
    }
    return json([]);
  });
  await page.goto('/');
  await page.getByRole('tab', { name: 'My Profile', exact: true }).click();
  return state;
}

for (const width of [390, 1440]) test(`badges show awards, live leaders and best consecutive days at ${width}px`, async ({ page }, testInfo) => {
  await page.setViewportSize({ width, height: 900 });
  const state = await setup(page);
  const badge = (key: string) => page.getByTestId(`badge-${key}`);
  await expect(badge('first-report').getByText('LOCKED', { exact: true })).toBeVisible();
  await expect(badge('kill-streak').getByText('LOCKED', { exact: true })).toBeVisible();
  await expect(badge('kill-streak')).toContainText('5 consecutive');
  await expect(badge('local-star').getByText('SHARE A PIN', { exact: true })).toBeVisible();
  await expect(page.getByText('Best Streak', { exact: true })).toHaveCount(0);
  const best = page.getByText('BEST CONSECUTIVE DAYS', { exact: true }).locator('..');
  await expect(best.getByText('0 days', { exact: true })).toBeVisible();
  const verified = page.getByText('VERIFIED KILLS', { exact: true }).locator('..');
  expect((await best.boundingBox())!.y).toBeCloseTo((await verified.boundingBox())!.y + (await verified.boundingBox())!.height, 1);

  state.progress = { first_report: true, kill_streak: true, weekly_top_killer: true, monthly_top_killer: true, local_star: true, local_star_available: true, best_streak: 7 };
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(badge('first-report').getByText('EARNED', { exact: true })).toBeVisible();
  await expect(badge('kill-streak').getByText('EARNED', { exact: true })).toBeVisible();
  for (const key of ['weekly-top-killer', 'monthly-top-killer', 'local-star']) await expect(badge(key).getByText('LEADING', { exact: true })).toBeVisible();
  await expect(best.getByText('7 days', { exact: true })).toBeVisible();
  await expect(page.getByText('STREAK', { exact: true }).locator('..').getByText('0 days', { exact: true })).toBeVisible();
  await badge('first-report').scrollIntoViewIfNeeded();
  await page.screenshot({ path: testInfo.outputPath('earned-badges.png') });

  // Current leader badges move, while permanent milestones and bests remain.
  state.progress.weekly_top_killer = false;
  state.progress.monthly_top_killer = false;
  state.progress.local_star = false;
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  for (const key of ['weekly-top-killer', 'monthly-top-killer', 'local-star']) await expect(badge(key).getByText('LOCKED', { exact: true })).toBeVisible();
  await expect(badge('first-report').getByText('EARNED', { exact: true })).toBeVisible();
  await expect(badge('kill-streak').getByText('EARNED', { exact: true })).toBeVisible();
  await expect(best.getByText('7 days', { exact: true })).toBeVisible();
  await page.reload();
  await page.getByRole('tab', { name: 'My Profile', exact: true }).click();
  await expect(best.getByText('7 days', { exact: true })).toBeVisible();
  await expect(badge('first-report').getByText('EARNED', { exact: true })).toBeVisible();
});

test('badge errors show unavailable rather than falsely locked, and can be retried', async ({ page }) => {
  const state = await setup(page);
  state.fail = true;
  await page.reload();
  await page.getByRole('tab', { name: 'My Profile', exact: true }).click();
  await expect(page.getByTestId('badge-first-report').getByText('UNAVAILABLE', { exact: true })).toBeVisible();
  await expect(page.getByTestId('badge-first-report').getByText('LOCKED', { exact: true })).toHaveCount(0);
  state.fail = false;
  state.progress.first_report = true;
  await page.getByRole('button', { name: 'Retry badges', exact: true }).click();
  await expect(page.getByTestId('badge-first-report').getByText('EARNED', { exact: true })).toBeVisible();
});
