import { test, expect, type Page } from '@playwright/test';
import { existsSync, readFileSync } from 'node:fs';

const env = existsSync('.env') ? readFileSync('.env', 'utf8') : '';
const api = (process.env.EXPO_PUBLIC_SUPABASE_URL ?? env.match(/^EXPO_PUBLIC_SUPABASE_URL=(.+)$/m)?.[1] ?? '').trim().replace(/^['"]|['"]$/g, '');
const viewer = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const author = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
const commenter = 'cccccccc-cccc-cccc-cccc-cccccccccccc';
const reportId = '11111111-1111-1111-1111-111111111111';
const names: Record<string, string> = { [viewer]: 'My Name', [author]: 'Same Name', [commenter]: 'Same Name' };
const photo = readFileSync('tests/fixtures/browser-inference/above.jpg');

async function openApp(page: Page) {
  test.skip(!api, 'Requires public Supabase configuration; all API requests are mocked.');
  const user = { id: viewer, aud: 'authenticated', role: 'authenticated', email: 'navigation@example.invalid', user_metadata: { display_name: names[viewer] }, app_metadata: {}, created_at: '2026-01-01T00:00:00Z' };
  const projectRef = new URL(api).hostname.split('.')[0];
  const payload = Buffer.from(JSON.stringify({ sub: viewer, exp: 4102444800, role: 'authenticated' })).toString('base64url');
  await page.addInitScript(({ projectRef, user, payload }) => {
    localStorage.setItem(`sb-${projectRef}-auth-token`, JSON.stringify({ access_token: `eyJhbGciOiJIUzI1NiJ9.${payload}.fixture`, refresh_token: 'fixture', token_type: 'bearer', expires_at: 4102444800, expires_in: 3600, user }));
  }, { projectRef, user, payload });
  const state = { periods: [] as string[], unavailable: '', opened: [] as string[] };
  await page.route(`${api}/**`, async route => {
    const req = route.request(), url = new URL(req.url()), name = url.pathname.split('/').at(-1);
    const json = (data: unknown) => route.fulfill({ contentType: 'application/json', body: JSON.stringify(data) });
    if (url.pathname.endsWith('/auth/v1/user')) return json(user);
    if (url.pathname.includes('/object/sign/') && req.method() === 'POST') {
      return json(req.postDataJSON().paths.map((path: string) => ({ path, signedURL: `/object/sign/profile-photos/${path}?token=fixture`, error: null })));
    }
    if (url.pathname.startsWith('/storage/') && req.method() === 'GET') return route.fulfill({ contentType: 'image/jpeg', body: photo });
    if (name === 'get_member_leaderboard') {
      state.periods.push(req.postDataJSON().p_period);
      return json([author, commenter, viewer].map((user_id, index) => ({ user_id, display_name: names[user_id], verified_kills: 8 - index })));
    }
    if (name === 'get_my_badge_progress') return json({ first_report: false, kill_streak: false, weekly_top_killer: false, monthly_top_killer: false, local_star: false, local_star_available: false, best_streak: 0 });
    if (name === 'get_profile_field_points') return json(3);
    if (name === 'community_profiles') {
      const id = url.searchParams.get('user_id');
      if (id?.startsWith('eq.')) {
        state.opened.push(id.slice(3));
        return json(id.slice(3) === state.unavailable ? null : { display_name: names[id.slice(3)] });
      }
      return json(Object.entries(names).map(([user_id, display_name]) => ({ user_id, display_name })));
    }
    if (name === 'reports') {
      const filter = url.searchParams.get('user_id');
      return json(filter && filter !== `eq.${author}` ? [] : [{ id: reportId, user_id: author, photo_path: `${author}/photo.jpg`, observed_on: '2026-12-01', created_at: '2026-12-01T00:00:00Z', caption: 'Profile navigation sighting', visibility: 'public', workflow_status: 'published', insects_ready: false, upvotes: 0, downvotes: 0 }]);
    }
    if (name === 'report_comments') return json([
      { id: '22222222-2222-2222-2222-222222222222', report_id: reportId, author_id: commenter, body: 'Another member comment', created_at: '2026-12-02T00:00:00Z' },
      { id: '33333333-3333-3333-3333-333333333333', report_id: reportId, author_id: viewer, body: 'My comment', created_at: '2026-12-01T00:00:00Z' },
    ]);
    if (name === 'friend_requests') return json(url.searchParams.has('order') ? [
      { id: '44444444-4444-4444-4444-444444444444', requester_id: viewer, recipient_id: author, status: 'accepted' },
      { id: '55555555-5555-5555-5555-555555555555', requester_id: commenter, recipient_id: viewer, status: 'pending' },
    ] : null);
    return json([]);
  });
  await page.goto('/');
  return state;
}

for (const width of [390, 1440]) {
  test(`rankings link names and avatars by ID and return to the selected period at ${width}px`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    const state = await openApp(page);
    await page.getByRole('tab', { name: 'Leaderboard', exact: true }).click();
    const rows = page.getByRole('button', { name: "View Same Name's profile", exact: true });
    await expect(rows).toHaveCount(2);
    await rows.nth(0).getByText('Same Name', { exact: true }).click();
    await expect(page.getByTestId(`member-profile-${author}`)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Add friend', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Back to leaderboard', exact: true }).click();
    await page.getByRole('tab', { name: 'Monthly', exact: true }).click();
    await expect.poll(() => state.periods).toEqual(['weekly', 'monthly']);
    await rows.nth(1).getByRole('img', { name: "Same Name's profile photo", exact: true }).click();
    await expect(page.getByTestId(`member-profile-${commenter}`)).toBeVisible();
    await page.getByRole('button', { name: 'Back to leaderboard', exact: true }).click();
    await expect(page.getByRole('tab', { name: 'Monthly', exact: true })).toHaveAttribute('aria-selected', 'true');
    await page.screenshot({ path: testInfo.outputPath('linked-leaderboard.png') });
    await page.getByRole('button', { name: "View My Name's profile", exact: true }).click();
    await expect(page.getByRole('tab', { name: 'My Profile', exact: true })).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByText('YOUR PROGRESS', { exact: true })).toBeVisible();
    expect(state.opened).toEqual([author, commenter]);
  });

  test(`comment authors open profiles from feeds and member profiles, including self links at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await openApp(page);
    const feedTile = page.getByTestId(`sighting-${reportId}`);
    await feedTile.getByRole('button', { name: 'Comments', exact: true }).click();
    await feedTile.getByTestId('comment-22222222-2222-2222-2222-222222222222').getByRole('button', { name: "View Same Name's profile", exact: true }).click();
    await expect(page.getByTestId(`member-profile-${commenter}`)).toBeVisible();
    await page.getByRole('button', { name: 'Back to sightings', exact: true }).click();
    await feedTile.getByRole('button', { name: "View Same Name's profile", exact: true }).first().click();
    const member = page.getByTestId(`member-profile-${author}`);
    await expect(member).toBeVisible();
    const profileTile = member.getByTestId(`profile-sighting-${reportId}`);
    await profileTile.getByRole('button', { name: 'Comments', exact: true }).click();
    await profileTile.getByTestId('comment-22222222-2222-2222-2222-222222222222').getByRole('button', { name: "View Same Name's profile", exact: true }).click();
    await expect(page.getByTestId(`member-profile-${commenter}`)).toBeVisible();
    await page.getByRole('button', { name: "Back to Same Name's profile", exact: true }).click();
    await expect(member).toBeVisible();
    await profileTile.getByRole('button', { name: 'Comments', exact: true }).click();
    await profileTile.getByRole('button', { name: "View My Name's profile", exact: true }).click();
    await expect(page.getByRole('tab', { name: 'My Profile', exact: true })).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByText('RECENT PUBLIC SIGHTINGS', { exact: true })).toHaveCount(0);
  });

  test(`friends and incoming requests open profiles and unavailable members have a way back at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const state = await openApp(page);
    await page.getByRole('tab', { name: 'My Profile', exact: true }).click();
    await page.getByRole('button', { name: 'View friends, 1 friend', exact: true }).click();
    await page.getByRole('dialog', { name: 'Friends and requests', exact: true }).getByRole('button', { name: "View Same Name's profile", exact: true }).click();
    await expect(page.getByTestId(`member-profile-${author}`)).toBeVisible();
    await page.getByRole('button', { name: 'Back to my profile', exact: true }).click();
    state.unavailable = commenter;
    await page.getByRole('button', { name: 'View friend requests, 1 request', exact: true }).click();
    await page.getByRole('button', { name: "View Same Name's profile", exact: true }).click();
    await expect(page.getByTestId(`member-profile-${commenter}`).getByRole('alert')).toContainText('Could not load this profile');
    await page.getByRole('button', { name: 'Back to my profile', exact: true }).click();
    await expect(page.getByRole('button', { name: 'View friends, 1 friend', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'View friend requests, 1 request', exact: true })).toBeVisible();
  });
}
