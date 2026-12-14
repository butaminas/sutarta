---
paths:
  - "server/api/**"
---

- A change in `server/api/` that changes what an endpoint returns bumps `API_REVISION` in `server/api/revision.js`: the mobile app caches responses per revision.
- Refactors and test-only changes must not bump it; Pēteris reverts those.
