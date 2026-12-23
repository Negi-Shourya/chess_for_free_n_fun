# Chess_for_free_n_fun cloud setup

With the publishable key blank, the browser uses the bundled games and puzzles. No database connection is needed to browse them. Cloud accounts and personal review sync require the steps below.

## Fast setup in the dashboard

1. Rotate any exposed secrets in the Supabase dashboard. Open the [SQL editor](https://supabase.com/dashboard/project/csurpvttevdaxkmqtqnt/sql/new) and verify the project name.
2. The desktop ZIP includes `supabase/SETUP.sql`. For a Git checkout regenerate it with `python scripts/make_sql.py`. Review and run this file **once** in a project without the Chess_for_free_n_fun tables. It creates four tables and loads 2,200 games and 10,000 puzzles in one transaction. The final query reports both counts.
3. If the editor cannot open the large file, run the migration alone first, then run the ten smaller files under `supabase/seed-parts` in number order. Skip this alternative if SETUP.sql succeeded.
4. Follow steps 4 and 5 below to enable account sign-in and set your browser-safe public key. Reload the updated deployment to verify sign-in.

## Alternative setup with a trusted database connection

1. In Supabase, revoke any privileged key that has been shared. Check API usage and audit logs for unexpected activity. Keep privileged keys, database passwords and connection strings out of this repository and the browser.
2. Open the SQL editor for your intended project. Review and run `supabase/migrations/20261223000100_chesslens.sql` once. It creates four new tables in `public`, explicit access grants and row-level security policies. It enables the pg_trgm extension for indexed name searches. Confirm the Data API exposes the public schema.
3. Seed from the project root on a trusted computer. Install Python 3.10+ and run `python -m pip install "psycopg[binary]>=3.2,<4"` in a virtual environment. Set the libpq environment variables below from the project's Connect dialog. Use a direct or session-pool connection with TLS and a trusted CA. Supply the password with a password manager or a private libpq password file outside the repo. Run `python scripts/seed_chess.py` once. The script validates the corpus, uses COPY and upserts both datasets in one transaction. Repeating a seed updates matching records and leaves older unmatched entries in place to preserve progress.
4. In Supabase Auth, enable email and password sign-in. Configure the Site URL for confirmation emails. With confirmation required, users confirm the email then sign in. The adapter keeps the session in memory and refreshes short-lived access tokens as needed. A page reload requires another sign-in.
5. In `dist/config.js`, verify the project URL. Set `SUPABASE_PUBLISHABLE_KEY` to the project's browser publishable key with the `sb_publishable_` prefix. Redeploy the site. A publishable key is public by design. Row-level security enforces ownership.

| Local variable | Value |
| --- | --- |
| PGHOST | Database host from Connect |
| PGPORT | Database port, usually 5432 |
| PGUSER | Database owner or migration user |
| PGDATABASE | Database name, usually postgres |
| PGSSLROOTCERT | Absolute path to the appropriate trusted root certificate file |
| PGPASSFILE | Optional path to a private libpq password file |

## Data model

| Table | Allowed access from the browser |
| --- | --- |
| cl_games | Everyone can read reviewed games, ordered by source position and indexed by player name |
| cl_puzzles | Everyone can read puzzle IDs, positions, lines, ratings and themes |
| cl_reviews | A signed-in account can read and upsert its own game reviews |
| cl_progress | A signed-in account can read its own solved IDs and insert one record per puzzle |

The authenticated account is identified by its Supabase access token. Explicit user ID filters complement database access policies. Neither a public user nor a signed-in user can write to shared game and puzzle tables. Only the trusted seed process needs a PostgreSQL connection. Deleting a Supabase Auth account cascades to that account's reviews and solved IDs.

## Checks

- Run `node tests/cloud.mjs` on Node 20+ for isolated local-file and mocked REST tests.
- `tests/supabase_local.py` is an integration test for an **empty, disposable** local PostgreSQL instance only. It creates two roles, a test Auth schema and fixture accounts. Use a fresh local instance on loopback port 5466 with pg_trgm available, Python and psycopg installed, and `CHESS_DISPOSABLE_TEST=yes` set. Run `python tests/supabase_local.py` and discard the instance. The test seeds the entire bundle twice, checks public reads, denies shared writes, and verifies that two accounts cannot view or overwrite each other's data.
- After deployment, sign in with two test accounts. Save a review and solve a puzzle under the first account, then verify that the second account cannot see either record. Confirm anonymous browsing still works and that the shared catalog is populated. Local tests do not verify a hosted project's configuration.

See [Supabase API keys](https://supabase.com/docs/guides/getting-started/api-keys), [row-level security](https://supabase.com/docs/guides/database/postgres/row-level-security) and [database connections](https://supabase.com/docs/guides/database/connecting-to-postgres).
