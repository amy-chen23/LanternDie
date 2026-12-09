# LanternDie documentation

Current implementation: Roboflow lanternfly detection and social up/downvotes.
The alive/dead classifier, approval tags and life-status review UI are retired.
Verified kills now count active lanternfly bounding boxes and remain separate
from social field points. The December 8 scoring migration supersedes the
November pause on credit allocation. See the [current scoring rollout](../supabase/README.md#box-based-verified-kills).

- [Badge awards and personal-best rollout](../supabase/README.md#badge-awards-and-personal-bests)
- [Current workflow and verified database rollout](IDENTIFICATION_SOCIAL_ONLY.md)
- [Detector jobs, retries and scheduler](REPORT_PROCESSING_PIPELINE.md)
- [Database, storage and permissions](REPORT_OVERHAUL_DATABASE.md)
- [Social voting and author reactions](AUTHOR_VOTING_ROLLOUT.md)
- [QA handoff and release checks](QA_RELEASE_HANDOFF.md)
- [Frontend handoff](FRONTEND_HANDOFF.md)

Migration 19 remains applied, with its credit-allocation pause superseded by
`20261208010000_detection_box_kill_credits`, applied December 8, 2026. Profiles,
rankings, streaks and badge progress use the box-based scoring rules.
See the rollout document for the distinction between hosted database verification
and local browser/native-export checks. Earlier classifier milestones, prototype
benchmarks and superseded review rollout instructions have been removed from docs.
