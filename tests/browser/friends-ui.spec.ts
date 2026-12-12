import { test, expect, type Page } from '@playwright/test';
import { existsSync, readFileSync } from 'node:fs';

const env = existsSync('.env') ? readFileSync('.env', 'utf8') : '';
const api = (process.env.EXPO_PUBLIC_SUPABASE_URL ?? env.match(/^EXPO_PUBLIC_SUPABASE_URL=(.+)$/m)?.[1] ?? '').trim().replace(/^['"]|['"]$/g, '');
const me = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const bob = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
const carol = 'cccccccc-cccc-cccc-cccc-cccccccccccc';
const dan = 'dddddddd-dddd-dddd-dddd-dddddddddddd';
const eve = 'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee';
const names: Record<string, string> = { [me]: 'My Name', [bob]: 'Bob', [carol]: 'Carol', [dan]: 'Dan', [eve]: 'Eve' };
type Relationship = { id: string; requester_id: string; recipient_id: string; status: string };
const relationship = (id: number, requester_id: string, recipient_id: string, status = 'pending'): Relationship => ({ id: `00000000-0000-0000-0000-${String(id).padStart(12, '0')}`, requester_id, recipient_id, status });

async function setup(page: Page) {
  test.skip(!api, 'Requires public config; every API request is mocked.');
  const state = { rows: [relationship(1, me, bob, 'accepted')], failNext: false, failReads: false, hold: false, responses: 0, release: () => {} };
  const user = { id: me, aud: 'authenticated', role: 'authenticated', email: 'friends-ui@example.invalid', user_metadata: { display_name: names[me] }, app_metadata: {}, created_at: '2026-01-01T00:00:00Z' };
  const projectRef = new URL(api).hostname.split('.')[0];
  const payload = Buffer.from(JSON.stringify({ sub: me, exp: 4102444800, role: 'authenticated' })).toString('base64url');
  await page.addInitScript(({ projectRef, user, payload }) => localStorage.setItem(`sb-${projectRef}-auth-token`, JSON.stringify({ access_token: `eyJhbGciOiJIUzI1NiJ9.${payload}.fixture`, refresh_token: 'fixture', token_type: 'bearer', expires_at: 4102444800, expires_in: 3600, user })), { projectRef, user, payload });
  await page.route(`${api}/**`, async route => {
    const req = route.request(), url = new URL(req.url()), name = url.pathname.split('/').at(-1);
    const json = (data: unknown) => route.fulfill({ contentType: 'application/json', body: JSON.stringify(data) });
    const fail = () => route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ message: 'Simulated failure' }) });
    if (url.pathname.endsWith('/auth/v1/user')) return json(user);
    if (name === 'get_my_badge_progress') return json({ first_report: false, kill_streak: false, weekly_top_killer: false, monthly_top_killer: false, local_star: false, local_star_available: false, best_streak: 0 });
    if (name === 'get_profile_field_points') return json(0);
    if (name === 'community_profiles') {
      const id = url.searchParams.get('user_id');
      return json(id?.startsWith('eq.') ? { display_name: names[id.slice(3)] } : Object.entries(names).map(([user_id, display_name]) => ({ user_id, display_name })));
    }
    if (name === 'friend_requests' && req.method() === 'GET') {
      if (state.failReads) return fail();
      return json(url.searchParams.has('order') ? state.rows : state.rows.find(row => url.searchParams.get('or')?.includes(row.requester_id) && url.searchParams.get('or')?.includes(row.recipient_id)) ?? null);
    }
    if (name === 'accept_friend_request' || (name === 'friend_requests' && req.method() === 'DELETE')) {
      state.responses++;
      if (state.hold) await new Promise<void>(resolve => { state.release = resolve; });
      if (state.failNext) { state.failNext = false; return fail(); }
      const id = name === 'accept_friend_request' ? req.postDataJSON().request_id : url.searchParams.get('id')?.slice(3);
      state.rows = name === 'accept_friend_request' ? state.rows.map(row => row.id === id ? { ...row, status: 'accepted' } : row) : state.rows.filter(row => row.id !== id);
      return json(null);
    }
    return json([]);
  });
  return state;
}

for (const width of [390, 1440]) {
  test(`friends, requests and sent tabs stay clear and synchronized at ${width}px`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    await page.clock.install();
    const state = await setup(page);
    await page.goto('/');
    await expect(page.getByRole('tab', { name: 'My Profile', exact: true })).toBeVisible();
    await expect(page.getByTestId('friend-request-badge')).toHaveCount(0);
    state.rows.push(relationship(2, carol, me), relationship(3, dan, me), relationship(4, me, eve));
    await page.clock.fastForward(4 * 60_000);
    await expect(page.getByTestId('friend-request-badge')).toHaveCount(0);
    await page.clock.fastForward(60_100);
    await expect(page.getByTestId('friend-request-badge')).toBeVisible();
    await page.getByRole('tab', { name: 'My Profile', exact: true }).click();
    await expect(page.getByRole('button', { name: 'View friends, 1 friend', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'View friend requests, 2 requests', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'View sent requests, 1 request', exact: true })).toBeVisible();
    await expect(page.getByText('DISPLAY NAME', { exact: true })).toHaveCount(0);
    await page.screenshot({ path: testInfo.outputPath('profile-friends-summary.png') });
    await page.getByRole('button', { name: 'View friend requests, 2 requests', exact: true }).click();
    const popup = page.getByRole('dialog', { name: 'Friends and requests', exact: true });
    await expect(popup.getByRole('tab', { name: 'Requests', exact: true })).toHaveAttribute('aria-selected', 'true');
    const request = popup.getByTestId(`friend-request-${relationship(2, carol, me).id}`);
    const declined = popup.getByTestId(`friend-request-${relationship(3, dan, me).id}`);
    await expect(request.getByRole('button', { name: 'Accept request', exact: true })).toHaveText('Accept request');
    await expect(request.getByRole('button', { name: 'Decline request', exact: true })).toHaveText('Decline request');
    await page.clock.runFor(300);
    await page.screenshot({ path: testInfo.outputPath('incoming-requests.png') });
    state.hold = true;
    await request.getByRole('button', { name: 'Accept request', exact: true }).click();
    await expect.poll(() => state.responses).toBe(1);
    await expect(request.getByRole('button', { name: 'Accept request', exact: true })).toBeDisabled();
    state.hold = false;
    state.release();
    await expect(request).toHaveCount(0);
    await expect(popup.getByText('Carol was added to your friends.', { exact: true })).toBeVisible();
    await expect(popup.getByRole('tab', { name: 'Friends', exact: true })).toHaveText('Friends (2)');
    state.failNext = true;
    await declined.getByRole('button', { name: 'Decline request', exact: true }).click();
    await expect(popup.getByRole('alert')).toContainText('Could not save your response');
    await expect(declined).toBeVisible();
    await declined.getByRole('button', { name: 'Decline request', exact: true }).click();
    await expect(declined).toHaveCount(0);
    await expect(popup.getByText('No new requests', { exact: true })).toBeVisible();
    await expect(page.getByTestId('friend-request-badge')).toHaveCount(0);
    await popup.getByRole('tab', { name: 'Sent', exact: true }).click();
    await expect(popup.getByText('Waiting for Eve to accept.', { exact: true })).toBeVisible();
    await popup.getByRole('button', { name: 'Cancel request', exact: true }).click();
    await expect(popup.getByText('Request to Eve canceled.', { exact: true })).toBeVisible();
    await expect(popup.getByText('No pending sent requests', { exact: true })).toBeVisible();
    await popup.getByRole('tab', { name: 'Friends', exact: true }).click();
    await expect(popup.getByText('Request to Eve canceled.', { exact: true })).toHaveCount(0);
    await expect(popup.getByRole('button', { name: "View Bob's profile", exact: true })).toBeVisible();
    await expect(popup.getByRole('button', { name: "View Carol's profile", exact: true })).toBeVisible();
    await expect(popup.getByRole('button', { name: 'Remove friend', exact: true })).toHaveCount(0);
    await popup.getByRole('button', { name: 'Manage friendship with Bob', exact: true }).click();
    await expect(popup.getByRole('button', { name: 'Remove friend', exact: true })).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath('friends-popup.png') });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await page.keyboard.press('Escape');
    await expect(popup).toHaveCount(0);
    await page.reload();
    await page.getByRole('tab', { name: 'My Profile', exact: true }).click();
    await page.getByRole('button', { name: 'View friends, 2 friends', exact: true }).click();
    await popup.getByRole('button', { name: 'Close friends list', exact: true }).click();
    await expect(popup).toHaveCount(0);
  });
}

test('failed friendship loads do not claim zero friends, and empty lists lead to Explore', async ({ page }) => {
  const state = await setup(page);
  state.failReads = true;
  await page.goto('/');
  await page.getByRole('tab', { name: 'My Profile', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Retry loading friends', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'View friends, 0 friends', exact: true })).toHaveCount(0);
  state.failReads = false;
  state.rows = [];
  await page.getByRole('button', { name: 'Retry loading friends', exact: true }).click();
  await page.getByRole('button', { name: 'View friends, 0 friends', exact: true }).click();
  await expect(page.getByText('No friends yet', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Find people in Explore', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Friends and requests', exact: true })).toHaveCount(0);
  await expect(page.getByRole('tab', { name: 'Explore', exact: true })).toHaveAttribute('aria-selected', 'true');
});
