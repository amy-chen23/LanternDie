import { test, expect } from '@playwright/test';
import { existsSync, readFileSync } from 'node:fs';

const env = existsSync('.env') ? readFileSync('.env', 'utf8') : '';
const api = (process.env.EXPO_PUBLIC_SUPABASE_URL ?? env.match(/^EXPO_PUBLIC_SUPABASE_URL=(.+)$/m)?.[1] ?? '').trim().replace(/^['"]|['"]$/g, '');
const owner = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const pendingId = '11111111-1111-1111-1111-111111111111';
const publishedId = '22222222-2222-2222-2222-222222222222';

for (const width of [390, 1440]) {
  test(`profile statistic labels and values open all of my submissions at ${width}px`, async ({ page }) => {
    test.skip(!api, 'Requires public configuration; every API request is mocked.');
    await page.setViewportSize({ width, height: 900 });
    const user = { id: owner, aud: 'authenticated', role: 'authenticated', email: 'stats@example.invalid', user_metadata: { display_name: 'Stats QA' }, app_metadata: {}, created_at: '2026-01-01T00:00:00Z' };
    const projectRef = new URL(api).hostname.split('.')[0];
    const payload = Buffer.from(JSON.stringify({ sub: owner, exp: 4102444800, role: 'authenticated' })).toString('base64url');
    await page.addInitScript(({ projectRef, user, payload }) => localStorage.setItem(`sb-${projectRef}-auth-token`, JSON.stringify({ access_token: `eyJhbGciOiJIUzI1NiJ9.${payload}.fixture`, refresh_token: 'fixture', token_type: 'bearer', expires_at: 4102444800, expires_in: 3600, user })), { projectRef, user, payload });
    await page.route(`${api}/**`, route => {
      const url = new URL(route.request().url()), name = url.pathname.split('/').at(-1);
      const json = (data: unknown) => route.fulfill({ contentType: 'application/json', body: JSON.stringify(data) });
      if (url.pathname.endsWith('/auth/v1/user')) return json(user);
      if (name === 'get_my_badge_progress') return json({ first_report: false, kill_streak: false, weekly_top_killer: false, monthly_top_killer: false, local_star: false, local_star_available: false, best_streak: 0 });
    if (name === 'get_profile_field_points') return json(-4);
      if (name === 'community_profiles') return json([{ user_id: owner, display_name: 'Stats QA' }]);
      if (name === 'report_kill_credits') return json([{ report_id: publishedId, dead_insects: 3 }]);
      if (name === 'reports') return json(url.searchParams.get('user_id') === `eq.${owner}` ? [pendingId, publishedId].map((id, index) => ({
        id, user_id: owner, created_at: '2026-12-08T00:00:00Z', photo_path: `${owner}/${id}.jpg`,
        observed_on: '2026-12-08', caption: index ? 'Published submission' : 'Pending submission',
        visibility: index ? 'public' : 'private', workflow_status: index ? 'published' : 'pending_detection',
        insects_ready: false, upvotes: 0, downvotes: 0,
      })) : []);
      return json([]);
    });
    await page.goto('/');
    for (const [label, value] of [['SUBMITTED REPORTS', '2'], ['VERIFIED KILLS', '3'], ['FIELD POINTS', '-4']]) {
      for (const clickValue of [false, true]) {
        await page.getByRole('tab', { name: 'My Profile', exact: true }).click();
        const row = page.getByText(label, { exact: true }).locator('..');
        await expect(row).toHaveAttribute('role', 'button');
        await expect(row.getByText(value, { exact: true })).toBeVisible();
        await row.getByText(clickValue ? value : label, { exact: true }).click();
        await expect(page.getByRole('tab', { name: 'My submissions', exact: true })).toHaveAttribute('aria-selected', 'true');
        await expect(page.getByRole('button', { name: 'Filter submissions by status: All', exact: true })).toBeVisible();
        await expect(page.getByTestId(`sighting-${pendingId}`)).toBeVisible();
        await expect(page.getByTestId(`sighting-${publishedId}`)).toBeVisible();
        // The next statistic click must reset a previously selected filter.
        await page.getByRole('button', { name: 'Filter submissions by status: All', exact: true }).click();
        await page.getByRole('menuitem', { name: 'Pending', exact: true }).click();
        await expect(page.getByTestId(`sighting-${publishedId}`)).toHaveCount(0);
      }
    }
  });
}
