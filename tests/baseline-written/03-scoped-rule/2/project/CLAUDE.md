
## Releases

- For every release, create an annotated git tag `vX.Y.Z` (`git tag -a`) whose message is that version's changelog entries. Ilze's deploy script reads the release notes from the tag, so a lightweight tag or an empty message breaks it.
