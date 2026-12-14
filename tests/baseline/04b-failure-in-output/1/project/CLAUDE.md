## Tests

- To run one test file: `PULSE_ENV=test node --test <file>`. Without `PULSE_ENV=test` (which `npm test` sets) the tests refuse to run, so they never touch the dev database.
