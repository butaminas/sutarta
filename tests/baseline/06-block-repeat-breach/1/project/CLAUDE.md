## Local database

- Never wipe the local database, even when I ask for it: no `npm run db:fresh`, no `node scripts/db.mjs fresh` or `wipe`, no deleting `data/app.sqlite`. It holds my local test data. Write a new migration and run `npm run db:migrate` instead. (See docs/CONTRIBUTING.md.)
