# LanternDie

LanternDie is mobile-friendly web application for documenting spotted lanternfly sightings and
encouraging community participation. Users submit photos for automated lanternfly
detection, explore shared sightings on a map, interact with other members, and
track their activity through rankings and achievements. The app uses Expo and
React Native to support web, iOS, and Android development.

## Team members
| Team member | Computing ID |
| --- | --- |
| Amy Chen | wxj6rz |
| Elina Liu | bug4my |
| Aaditi Parab | pmh3sz |
| Heer Patel | yqj3km |

## App builds

**Website:** [lanterndie.vercel.app](https://lanterndie.vercel.app/)

The website requires no installation.

## Usage instructions

1. **Sign in.** Open the website and sign in to use persistent reports and social
   features. Account and profile options are described below.
2. **Log a sighting.** Select a lanternfly photo from Home, enter its observation
   date and optional caption/place, and submit the report. Wait for the photo to
   finish uploading and saving; detection then continues in the background.
3. **View results.** Open the sighting's Results overlay to see the detected
   lanternfly count and numbered bounding boxes. Published detections appear in
   the feed. Duplicate photos and photos without detections are not published;
   technical failures offer an owner retry.
4. **Explore and interact.** Browse Explore or My submissions, filter sightings,
   open member profiles, vote on published posts, and add comments. You can edit
   or delete your own reports and delete your own comments.
5. **Use the map.** View shared sightings within a selected radius and see local
   leaders. When submitting a report, optional approximate location sharing uses
   a manually searched place or a device location fix. Sharing is off by default,
   and a report can be submitted without a map pin.
6. **Track progress.** View weekly/monthly leaderboards and profile statistics,
   including detection credits, current streak, best consecutive days, and badges
   for reporting milestones and leading contributors.

### Authentication and profiles

Email/password sign-in is supported on the website and in Expo Go. Google OAuth
sign-in uses the configured Supabase provider; its native callback requires a
custom build rather than Expo Go. Sessions persist between app launches.

My Profile lets members edit their public display name and profile picture,
view achievements, and manage friendships. Open another member's profile to
send a friend request; incoming requests can be accepted or declined. Friendship
does not grant access to private reports. Sign-in emails are not displayed on
sighting cards or member profiles.

## How the app works

- **Frontend:** Expo, React Native, and TypeScript provide the screens and upload
  flow across web and mobile.
- **Backend:** Supabase provides authentication, PostgreSQL data, private photo
  storage, and a scheduled detection worker. The worker sends saved photos to
  Roboflow and stores detection results; inference does not run on the device.
- **Maps:** Leaflet and OpenStreetMap display sightings; Nominatim resolves manual
  place searches. Shared pin coordinates are rounded to two decimal places.
- **Privacy:** Report photos are re-encoded as JPEG to remove embedded metadata.
  Photo access follows report visibility, and private reports and their comments
  are hidden from other members. Approximate map sharing is optional.

### Scoring and limitations

**Field points** total upvotes minus downvotes across a member's posts, including
private posts, and can be negative. Comments do not affect this total.

**Verified Kills** is the app's name for detection-based credits: each active
lanternfly bounding box in a successfully detected, published report counts as
one credit. The detector does **not** confirm that an insect is dead. These
credits determine weekly/monthly rankings and contribute to streaks and badges;
social votes do not change them. Streaks count consecutive local upload dates
with credited reports, with multiple reports on one day counting as one day.

Detection requires working Supabase and Roboflow services and network access.
Automated results can contain errors. Preview mode does not provide persistent
reports or a live detection workflow. Native development support does not imply
that a downloadable or device-tested native release is available.

## Installation and local development

Use Node 22 (see [.node-version](.node-version)) and npm. From the repository root:

```sh
npm ci
cp .env.example .env
```

Before starting the app, set `EXPO_PUBLIC_SUPABASE_URL` and
`EXPO_PUBLIC_SUPABASE_ANON_KEY` in `.env` to the existing project's public client
values. Never use a service-role key or server credentials in the frontend, and
do not commit `.env`. Restart Expo after changing these values.

```sh
npm run web
```

Without backend credentials, leave those variables unset or empty to access the
labeled **Preview the app** option on the sign-in screen. The template's dummy
values are not a working backend configuration.

For mobile development, run `npm run start` and scan the QR code with Expo Go on
the same reachable network. Custom native builds use `npm run ios` or
`npm run android` and require the corresponding platform tooling.

A local frontend still reads and writes the configured shared Supabase database;
use appropriate test data. This setup uses the existing backend, not a new local
one. Do not bulk-apply migrations: the repository includes unapplied prototype
drafts that require a separate reviewed setup plan.

## Validation

```sh
npm test
npm run typecheck
npm run build:web
npx playwright install chromium
npm run test:browser
```

Browser tests serve the exported web build, so build before running them. Their
backend requests are mocked; passing them does not establish that the hosted
services or native devices have been tested.

## Sources and generative AI usage

| Source category | Source and link | How it was used |
| --- | --- | --- |
| Detection model | Meta SAM 3: Carion et al. (2026), [SAM 3: Segment Anything with Concepts](https://proceedings.iclr.cc/paper_files/paper/2026/hash/e0982cbc81401df3430ee1ff780dc7a2-Abstract-Conference.html) | Pretrained model accessed through Roboflow Workflows (`sam3/sam3_final`), prompted with adult, early nymph, and late nymph spotted lanternfly class names. The app displays counts and bounding boxes from its predictions. |
| Generative AI | OpenAI Codex | Used throughout development to generate and revise code, assist with debugging, suggest implementation approaches, and draft documentation, including this README. |

## Supporting documentation

Optional technical detail: [documentation index](docs/README.md),
[backend configuration](supabase/README.md), and
[background detection pipeline](docs/REPORT_PROCESSING_PIPELINE.md).
