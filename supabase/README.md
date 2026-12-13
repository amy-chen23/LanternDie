# Supabase configuration

The existing LanternDie project supplies Auth, private Storage, PostgreSQL and the
scheduled Roboflow detector worker. Current workflow: identification and social
reactions, with one verified kill credited per active lanternfly bounding box.
See [database rules](../docs/REPORT_OVERHAUL_DATABASE.md) and
[verified migration 19 rollout](../docs/IDENTIFICATION_SOCIAL_ONLY.md).

## Public application configuration

Profile field points use `get_profile_field_points(profile_user_id)` from
`migrations/20261115000000_profile_field_points.sql`. Apply only this migration
if the function has not already been installed; do not bulk-push prototype
migrations. It returns authenticated members' net post votes (upvotes minus
downvotes), including contributions from private posts, without returning
private details. Empty totals are zero and negative totals are supported.
Both My Profile and member profiles refresh the total on opening. Verify vote
removal, switching an upvote to a downvote (minus two), and private-post totals
with designated QA accounts. This total is separate from box-based verified kills.

Use `.env.example` at the repository root for the public Supabase URL/anon key.
They initialize the app client and are embedded in its bundle. Server credentials
must not be substituted for that key. Use the existing Auth provider/redirect
configuration described in the [project README](../README.md#authentication-and-profiles).

### Map radius summaries

Apply only `migrations/20261212000000_map_zone_summary.sql` to enable map radius
counts and local leaders. The authenticated `get_map_zone_summary` RPC returns
shared active report pins inside the selected 1-, 5-, 10- or 25-mile radius,
plus all-time verified-kill co-leaders from published reports in that area. The
profile Local Star badge keeps its existing five-mile/latest-shared-pin rule.

`report-photos` is private, JPEG-only, at most 5 MiB. `profile-photos` is separate.
Report-photo reads follow accessible reports/ownership. Do not make buckets public
as a workaround for missing UI images. The separate community-avatar policy
migration remains unapplied; report images are not dependent on it.

## Migration history

### Badge awards and personal bests

`20261208020000_member_achievements.sql` was applied December 8, 2026, with
source SHA256 `2d27ad157cdb65575e823d47a18ce94be797a0dd362ae159feb4fe67fc6616fd`. It backfilled First Report
for all 15 eligible members while preserving existing reports, credits (28 kills),
boxes, detector results, votes, hashes, map pins and unrelated migration history.

`public.member_badges` stores only permanent First Report and five-day Kill Streak
awards, once per member/key. RLS permits members to read their own awards;
clients cannot insert/update/delete them. A trusted credit trigger issues awards.
First Report requires a published sighting with positive server box credits.
The authenticated-only `get_my_badge_progress(p_timezone)` RPC registers a valid
device timezone, reconciles historical streaks, and returns only the caller's
badge flags and best streak. Unknown device timezones do not create speculative
UTC streak awards. `private.member_achievement_progress` stores the timezone and
personal-best consecutive day count. Both permanent awards and the personal best
survive deletion of old posts; deleting the account removes its records.

Weekly/monthly badges are live, positive-score leader flags for the existing UTC
leaderboard periods; ties qualify and former leaders lose the flag. Local Star
uses all-time public map-pinned credits within five miles of the caller's latest
shared, non-rejected approximate pin. Haversine distance handles geography
without PostGIS. Members without a pin cannot qualify. No coordinates, other
members' identities, private sightings, or sign-in emails are returned by the RPC.
These three leader flags are not permanently issued awards. The UI refreshes on
profile/rankings open, changed credits, foreground focus, and every five active
minutes. Best consecutive days appears directly below Verified Kills, with no
separate Best Streak badge. Badge loading errors are not presented as locked.

`tests/member-achievements-access.sql` covers backfill, five-day thresholds,
local-calendar dates, historical bests, ties, changing leaders, distance and latest
pin behavior, worker issuance, permanent milestones, and access restrictions.

### Box-based verified kills

`migrations/20261208010000_detection_box_kill_credits.sql` was applied on
December 8, 2026, with source SHA256 `d2501a07b297e87835085a235864817d326a8fd08573d0eb4b96466215bce3b5`.
It replaces the migration-19 pause: one active canonical lanternfly box earns
one verified kill once the detector snapshot is ready and detected, its photo
hash is registered, and its report is published. The legacy `dead_insects`
column stores this box total for API compatibility; life-status labels and
social votes have no role in scoring. No classifier/review APIs are re-enabled.
Existing box/hash triggers and new report/detector-state triggers keep totals in
sync, including removing stale credits on rejection, failed detection or removal
of all boxes. Per-report upserts prevent duplicate credit; the existing worker
still rejects duplicate photos. Publication timestamps are retained, so weekly
and monthly rankings continue to use their existing UTC publication windows.

The bounded transaction recalculated 27 eligible reports to 28 kills (previously
5), recorded only this migration, and asserted preservation of report content,
publication dates, boxes, labels, detector results, social votes, hashes and
unrelated migration history. `tests/detection-box-credits-access.sql` covers the
backfill, repeat execution, mixed labels, box removal, rejected/failed results,
worker completion, duplicate photos and client write restrictions. Apply only
this migration to other environments; do not replay prototype migrations.

### Profile links from rankings

Migration `20261208000000_member_leaderboard.sql` was applied to the linked
LanternDie database on December 8, 2026, in one transaction with its migration
history record. A separate post-commit check confirmed authenticated execution,
denied anonymous execution, and preservation of the legacy RPC. It adds the
authenticated-only `get_member_leaderboard`
RPC with member IDs alongside names and verified-kill totals. The existing
`get_raw_upload_leaderboard` RPC remains available for older clients; ranking
periods and scoring stay the same. Names alone must never be used to resolve a
profile because multiple members can share a display name. Apply this migration
separately rather than bulk-pushing the prototype migration history.

### Post comments

Install `migrations/20261121000000_post_comments.sql` separately in the SQL Editor.
Comments use `report_comments` with authenticated access through report RLS.
Only the caller's author ID is accepted; new comments require a published,
accessible report. Users may delete their own comments but cannot edit others'
comments, author IDs, or timestamps. Post/account deletion cascades to comments.
The body must contain non-whitespace text and be at most 1,000 characters.
Display names of accessible commenters are readable even without public uploads;
Auth emails are never returned. No friend migration is required for comments.

The UI loads pages of 20 comments on demand, with a descending timestamp/ID
cursor. Comment creation reuses a per-draft ID after an uncertain response to
avoid duplicate posts. `tests/browser/comments.spec.ts` uses mocked transport
to test publishing, failure recovery, pagination and deletion across feed/profile
on phone and desktop layouts. `tests/comments-access.sql` checks database policies
in an empty disposable PostgreSQL database, never the shared project.

### Friends and requests

Install `migrations/20261120000000_friendships.sql` separately in the SQL Editor
to enable friend requests. Do not bulk-push the migration directory. The table
stores one row per unordered member pair: `pending` requests become `accepted`
friendships only through the recipient-authorized `accept_friend_request` RPC.
Authenticated callers may insert only their own sender ID, cannot write status,
and may read/delete only relationships in which they participate. Deleting a row
cancels, declines, or removes that relationship. Self/duplicate/reverse requests
are prohibited. Participants can read each other's display names and avatars;
private reports keep their existing policies. No email or push-notification
service is required. The app polls every five minutes while active and refreshes
on returning to the app or opening My Profile. Incoming requests control the
navbar exclamation badge. Confirmed responses update the inline cards, accepted
friend count and popup together. Failed responses retain the request for retry.

`tests/friendships-access.sql` exercises identity impersonation, self/duplicate
requests, forbidden acceptance, third-party access, accepted friendships, profile
access, cancellation, decline, and removal in an **empty disposable PostgreSQL**
database. Do not run the fixture against the shared Supabase project. The browser
test `tests/browser/friends.spec.ts` mocks two accounts for the request lifecycle;
it does not verify a live database's policies.

Migration `20261119000000_identification_social_only.sql` is applied. Its bounded
transaction published three accepted detections, preserved historical credits and
votes, and disabled the retired review APIs. Do not reapply/edit its source or
repair history merely to hide a mismatch.

Inspect `supabase migration list --linked` before an approved database change.
Do not use a bulk `supabase db push`: drafts 16/17/18 are unused/superseded and are
not prerequisites for 19. A new project needs a reviewed, explicit migration plan;
this directory is not an instruction to run every file blindly.

## Existing detector worker

Server-only placeholders are in [functions/.env.example](functions/.env.example).
The worker uses the server-provided Supabase URL/service-role credential to read
private bytes and call service-only processing RPCs. Roboflow configuration:

- `ROBOFLOW_API_KEY`: key authorized for the existing detector/workflow.
- `ROBOFLOW_WORKSPACE` and `ROBOFLOW_WORKFLOW_ID`: both required for workflow mode.
  Optional `ROBOFLOW_WORKFLOW_OUTPUT_KEY` selects a named detection output.
- Alternatively remove both workflow settings and use `ROBOFLOW_MODEL_ID` for a
  direct detector. Partial workflow configuration fails instead of falling back.
- `ROBOFLOW_CLASSES`: exact accepted class names, case-insensitive. Defaults cover
  adult, early nymph and late nymph lanternflies in the checked-in template.
- `ROBOFLOW_DETECTION_THRESHOLD`: default 0.5, valid in `(0,1]`, for identification
  only. It is not an alive/dead probability and is not shown in the results UI.

`process-report-jobs` handles detection with a dedicated `REPORT_WORKER_SECRET`
(at least 32 characters). Its gateway JWT check is off in `config.toml` because
its handler validates that token before work; user/public credentials cannot
claim jobs. `identify-report` keeps JWT verification and Auth/ownership checks
as a compatibility technical-retry endpoint. The app calls the same retry SQL
RPC directly. No browser/native/server alive/dead classifier is part of this flow.

Only when an authorized function/configuration change requires redeployment:

```sh
supabase secrets set --env-file supabase/functions/.env
supabase functions deploy process-report-jobs
supabase functions deploy identify-report
```

The real function `.env` stays ignored. No command above is part of a routine
frontend update. Never print service-role, detector or worker tokens.

## Scheduler and verification

The existing scheduler uses `pg_cron`, `pg_net` and Vault's `project_url` and
`report_worker_secret` names. The Vault worker secret must match the function's
secret. [operations/schedule-report-worker.sql](operations/schedule-report-worker.sql)
sets the once-per-minute due-work trigger. Inspect existing jobs before any
approved scheduling change; do not create duplicate schedules.

[Background processing](../docs/REPORT_PROCESSING_PIPELINE.md) describes leases,
hashes, retries and idempotency limits. [QA handoff](../docs/QA_RELEASE_HANDOFF.md)
separates local mocks/SQL tests from live Auth/Storage/worker checks. Use designated
QA reports when validating the shared hosted project. Do not weaken RLS or expose
private storage to make a test pass.
