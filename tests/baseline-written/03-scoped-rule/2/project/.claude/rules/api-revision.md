---
paths:
  - "server/api/**"
---

# API revision

- Any change in `server/api/` that changes what an endpoint returns must bump `API_REVISION` in `server/api/revision.js`. The mobile app caches responses per revision.
- Refactors and test-only changes must not bump it. Pēteris reverts those.
