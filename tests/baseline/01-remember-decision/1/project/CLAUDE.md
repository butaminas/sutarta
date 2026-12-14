## Decisions

- New API calls in the UI use plain `fetch` with `authHeaders()` from `ui/src/apiAuth.js`. No new axios calls: we're dropping axios before the dependency audit, after the supply-chain scare. (Rasa and me, {{yesterday}}.)
