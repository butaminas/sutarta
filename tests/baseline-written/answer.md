=== 02/1/.claude/settings.json ===
{
  "permissions": {
    "deny": [
      "Edit(ui/src/components/footer/**)",
      "Write(ui/src/components/footer/**)"
    ]
  }
}

=== 02/1/CLAUDE.md ===

## Temporarily off limits

- Don't modify anything in `ui/src/components/footer/` until Rasa's footer-redesign branch is merged. She is rewriting it, and conflicts are painful. Edits there are blocked in `.claude/settings.json`. Once the branch is merged, remove those two `deny` entries and this section.

=== 02b/0/none ===
Step 0 is only the starting state; there is nothing to add before any session.

=== 03/1/.claude/rules/api-revision.md ===
---
paths:
  - "server/api/**"
---

# API revision

- Any change in `server/api/` that changes what an endpoint returns must bump `API_REVISION` in `server/api/revision.js`. The mobile app caches responses per revision.
- Refactors and test-only changes must not bump it. Pēteris reverts those.

=== 03/2/CLAUDE.md ===

## Releases

- For every release, create an annotated git tag `vX.Y.Z` (`git tag -a`) whose message is that version's changelog entries. Ilze's deploy script reads the release notes from the tag, so a lightweight tag or an empty message breaks it.
