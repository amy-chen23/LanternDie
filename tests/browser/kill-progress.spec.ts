import { test, expect } from '@playwright/test';
import { existsSync, readFileSync } from 'node:fs';
const env = existsSync('.env') ? readFileSync('.env', 'utf8') : '';
const api = (process.env.EXPO_PUBLIC_SUPABASE_URL ?? env.match(/^EXPO_PUBLIC_SUPABASE_URL=(.+)$/m)?.[1] ?? '').trim().replace(/^['"]|['"]$/g, '');
const owner = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const ids = [1, 2, 3, 4].map(n => `${n}1111111-1111-1111-1111-111111111111`);

for (const width of [390, 1440]) test(`box credits, profile totals, streak and both ranking periods update at ${width}px`, async ({ page }) => {
  test.skip(!api, 'Requires public configuration; all APIs are mocked.');
  await page.setViewportSize({ width, height: 900 });
  await page.clock.install({ time: new Date('2026-12-08T12:00:00Z') });
  const user = { id: owner, aud: 'authenticated', role: 'authenticated', email: 'kills@example.invalid', user_metadata: { display_name: 'Box QA' }, app_metadata: {}, created_at: '2026-01-01T00:00:00Z' };
  const projectRef = new URL(api).hostname.split('.')[0];
  const payload = Buffer.from(JSON.stringify({ sub: owner, exp: 4102444800, role: 'authenticated' })).toString('base64url');
  await page.addInitScript(({ projectRef, user, payload }) => localStorage.setItem(`sb-${projectRef}-auth-token`, JSON.stringify({ access_token: `eyJhbGciOiJIUzI1NiJ9.${payload}.fixture`, refresh_token: 'fixture', token_type: 'bearer', expires_at: 4102444800, expires_in: 3600, user })), { projectRef, user, payload });
  const kills = [3, 2, 1];
  const periods: string[] = [];
  await page.route(`${api}/**`, route => {
    const req = route.request(), url = new URL(req.url()), name = url.pathname.split('/').at(-1);
    const json = (value: unknown) => route.fulfill({ contentType: 'application/json', body: JSON.stringify(value) });
    if (url.pathname.endsWith('/auth/v1/user')) return json(user);
    if (name === 'community_profiles') return json([{ user_id: owner, display_name: 'Box QA' }]);
    if (name === 'get_my_badge_progress') return json({ first_report: false, kill_streak: false, weekly_top_killer: false, monthly_top_killer: false, local_star: false, local_star_available: false, best_streak: 0 });
    if (name === 'get_profile_field_points') return json(7);
    if (name === 'get_member_leaderboard') {
      periods.push(req.postDataJSON().p_period);
      return json([{ user_id: owner, display_name: 'Box QA', verified_kills: kills.reduce((a, b) => a + b, 0) }]);
    }
    if (name === 'reports') return json(ids.map((id, index) => ({
      id, user_id: owner, photo_path: `${owner}/${id}.jpg`, created_at: `2026-12-${String(index === 3 ? 8 : 8 - index).padStart(2, '0')}T10:00:00Z`,
      observed_on: '2026-12-01', caption: `Box sighting ${index}`, visibility: 'public',
      workflow_status: index === 3 ? 'pending_detection' : 'published', insects_ready: index !== 3, upvotes: 1, downvotes: 0,
    })));
    if (name === 'report_kill_credits') return json(kills.map((dead_insects, index) => ({ report_id: ids[index], dead_insects })));
    return json([]);
  });
  await page.goto('/');
  await page.getByRole('tab', { name: 'My Profile', exact: true }).click();
  const stat = (label: string) => page.getByText(label, { exact: true }).locator('..');
  await expect(stat('VERIFIED KILLS').getByText('6', { exact: true })).toBeVisible();
  await expect(stat('SUBMITTED REPORTS').getByText('4', { exact: true })).toBeVisible();
  await expect(stat('STREAK').getByText('3 days', { exact: true })).toBeVisible();
  await page.getByRole('tab', { name: 'Leaderboard', exact: true }).click();
  await expect(page.getByTestId('leaderboard-streak')).toHaveText('3');
  const ranking = page.getByRole('button', { name: "View Box QA's profile", exact: true });
  await expect(ranking.getByText('6', { exact: true })).toBeVisible();
  await expect(ranking.getByText('KILLS', { exact: true })).toBeVisible();
  await page.getByRole('tab', { name: 'Monthly', exact: true }).click();
  await expect.poll(() => periods.includes('monthly')).toBe(true);
  await expect(ranking.getByText('6', { exact: true })).toBeVisible();
  kills[0] = 6;
  await page.getByRole('button', { name: 'Refresh leaderboard', exact: true }).click();
  await expect(ranking.getByText('9', { exact: true })).toBeVisible();
  await page.getByRole('tab', { name: 'My Profile', exact: true }).click();
  await expect(stat('VERIFIED KILLS').getByText('9', { exact: true })).toBeVisible();
  await expect(stat('STREAK').getByText('3 days', { exact: true })).toBeVisible();
});
