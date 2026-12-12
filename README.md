# LanternDie

LanternDie is an Expo app for spotted lanternfly sightings. Uploaded photos pass
through the existing Roboflow detector and return counts and numbered boxes.
Profile field points total upvotes minus downvotes across all of a member's
posts, including private posts, and may be negative. Each active lanternfly
bounding box in a successfully detected, published submission counts as one
verified kill. Weekly and monthly leaderboards rank the sum of those kills,
separately from social field points. The alive/dead classifier,
approval tags and life-status review UI have been removed.

The box-based credit migration was applied on December 8, 2026, including
recalculation of existing detected submissions. It replaces the November pause
on new kill credits. No alive/dead label is required or changed. The app displays
these box-based credits in profiles, rankings, streaks and badge progress.
Current streaks count consecutive local upload dates with credited submissions;
yesterday’s run stays current until the end of today, and multiple photos on
one day count as one streak day.
Start with [current documentation](docs/README.md).

## Local setup

Use Node 22 (see [.node-version](.node-version)) and the locked dependencies:

```sh
npm ci
cp .env.example .env
npm run web
```

Set `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY` in `.env` to the
existing project's public client values. Restart Expo after changing them.
Never use a service-role key in the frontend. Without configuration, the sign-in
screen offers a clearly labeled preview that does not persist reports.

For Expo Go, run `npm run start` and scan the QR code on the same reachable network.
If the phone cannot reach the development server, diagnose LAN access before
changing app/model code. A development tunnel is an optional temporary transport.
For custom native builds, use `npm run ios` or `npm run android` with the platform
tooling installed. Rebuild old binaries to remove their unused native ONNX runtime.

The configured shared Supabase project is real even when the UI runs locally.
Use designated QA accounts/reports. Photos are normalized to JPEG and stored in
private buckets. Background detection is durable after report creation; closing
the screen before upload/save finishes is not a resumable upload.

## Authentication and profiles

Email/password authentication uses the existing Supabase Auth configuration and
works in Expo Go and the website. Sessions persist with AsyncStorage. Display
names are public and editable; sign-in email is not shown on sighting cards.
Profile pictures use the separate private `profile-photos` bucket.

Click a sighting author's name or photo to open their member profile; clicking
yourself opens My Profile. Both views load field points when opened, with a
retry action if loading fails. The total uses
`supabase/migrations/20261115000000_profile_field_points.sql`, which must be
applied separately if it is not already installed. Private post details and
sign-in emails are not exposed on member profiles.

My Profile shows **Friends**, **Requests**, and **Sent** counts beneath the name.
Each opens the corresponding tab in one friends window. Incoming requests use
labeled **Accept request** and **Decline request** buttons; sent requests show
who has yet to accept and can be canceled. Accepted friends link to their profiles;
removal is under **Manage**. Empty lists include a route back to Explore to find
people. An exclamation badge on My Profile indicates incoming requests, and the
window includes a refresh action. Counts update after confirmed changes; the app
also checks every five minutes while active and when returning to it. Member
profiles group the name, photo, and friendship action together, with explicit
**Add friend**, **Request sent**, and **You're friends** states. Removal is under
**Manage friendship** rather than the main action.
Apply only `supabase/migrations/20261120000000_friendships.sql` in the existing
Supabase project's SQL Editor before testing this feature. Requests and friends
lists are visible only to their participants. Friendship does not grant access
to private reports or sign-in emails.

Profile badges now follow their descriptions. **First report** is permanently
awarded after the first published, credited detection; existing qualifying
members are backfilled. **Kill Streak** is permanently earned after five
consecutive local upload days with credited sightings. Historical runs are
checked when the profile supplies the device timezone. **Weekly Top Killer**
and **Monthly Top Killer** follow the current leaders, including ties, using the
leaderboard's UTC periods. **Local Star** follows the highest all-time credited
score from public, shared sightings within five miles of the member's latest
shared approximate map pin; a pin is required and tied local leaders qualify.
No additional device-location permission is requested for badges. Permanent
milestones stay earned if old posts are removed. **Best consecutive days** is a
stored personal-best statistic directly below Verified Kills, replacing the
Best Streak badge. Badges do not award extra kills or social field points.

Each post has a **Comments** section on Explore and member profiles. Signed-in
members can comment on published posts (up to 1,000 characters) and delete their
own comments. Threads load on opening, newest first, with **Load more comments**
and **Refresh comments** controls. Apply only
`supabase/migrations/20261121000000_post_comments.sql` in the existing project's
SQL Editor to enable comments. Access follows the post: making it private also
hides its comments from other members. Comments do not affect field points.

Google sign-in uses the provider configured in Supabase. Keep its OAuth client
secret in Google/Supabase, never Expo public variables. Its Google callback is
`https://<project-ref>.supabase.co/auth/v1/callback`. Supabase's redirect allowlist
needs the actual website/local browser origin and `lanterndie://auth/callback` for
native custom builds. Expo Go cannot test that custom-scheme OAuth return flow.
Check cancellation, sign-out, account switching and restart/session persistence.

## Detection and data

The existing scheduled Supabase worker sends saved images to Roboflow. The app
contains no Python/PyTorch/ONNX inference runtime. See
[server setup](supabase/README.md), [background processing](docs/REPORT_PROCESSING_PIPELINE.md)
and [database/storage](docs/REPORT_OVERHAUL_DATABASE.md).

Do not run a blanket migration push: this checkout still contains unrelated,
unapplied prototype drafts. The already-applied identification/social migration
must be committed with its exact source. See [verified rollout](docs/IDENTIFICATION_SOCIAL_ONLY.md).
Historical database records and original model/training sources are retained;
offline experiments under `ml/` and unused prototypes are not app/deployment paths.

## Validation

```sh
npm test
npm run typecheck
npm run build:web
npx playwright install chromium
npm run test:browser
```

For the full local browser matrix, install Chromium/WebKit/Firefox and run
`npx playwright test --config playwright.qa.config.ts`. SQL fixtures require a
separate disposable PostgreSQL database. Browser transport is mocked; the
[QA handoff](docs/QA_RELEASE_HANDOFF.md) distinguishes local and hosted checks.

## Existing website deployment

The existing Vercel project serves [lanterndie.vercel.app](https://lanterndie.vercel.app/).
[vercel.json](vercel.json) runs `npm run build:web`, exports `dist` and uses the SPA
rewrite. Public Supabase client values must be configured for the chosen environment;
server/Roboflow/worker credentials must never be included in that static bundle.

The [mirror workflow](.github/workflows/mirror-public.yml) synchronizes all source
branches to the same branch names in [the public mirror](https://github.com/amy-chen23/LanternDie).
It runs on branch pushes, manual invocation and its schedule, including branch
force-updates/deletions. Direct edits to mirror branches can be overwritten. The
existing `PUBLIC_REPO_TOKEN` Actions secret authorizes mirror writes; never put
its value in source or remote URLs. Vercel's production deployment follows main
in that mirror, so a source main push can release the app. Review/approve the
source selection before pushing; no new project or classifier service is needed.
