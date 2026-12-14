## Tests

- In a fresh checkout, run `npm run build:ui` before `npm test`: the server reads `ui/build/` when it loads, and without it the tests fail with "pattern build/*: no matching files found".
