---
name: migrate
description: Apply database migrations to a named target — local or production — and verify they landed. Use after adding a file to db/migrations, or when a schema change needs to reach the other database.
disable-model-invocation: true
---

# Migrate

Apply `db/migrations/*.sql` to a database you have named out loud, and prove it
arrived.

**Why this exists rather than `make db-migrate`:** that target hardcodes local.

```make
PSQL := psql -v ON_ERROR_STOP=1 -d aptright     # always local
db-migrate:
	@for f in db/migrations/*.sql; do $(PSQL) -q -f $$f; done
```

It is correct for a cold start on a laptop and cannot reach Neon. Production
migrations have been applied by hand, one `psql -f` at a time, which is how
migration 025 and an 858,134 row load once went to local while the session
believed they were production — the bug being fixed stayed live and the fix was
reported as shipped.

---

## 0. Name the target before anything else

```bash
vercel env pull /tmp/.env.prod --environment=production --yes
PROD=$(sed -n 's/^DATABASE_URL=["'"'"']\{0,1\}\([^"'"'"']*\).*/\1/p' /tmp/.env.prod | head -1)
LOCAL=postgres://yousef@127.0.0.1:5432/aptright

for u in "$LOCAL" "$PROD"; do node -e "console.log(new URL('$u').hostname)"; done
```

Ask which target the user wants. **Default to both**, in the order local then
production: a migration that fails should fail on the laptop.

A `psql` write against Neon will ask for confirmation — that is the
`show-database` hook, and it is doing its job. Read the hostname in the prompt
before approving.

---

## 1. Re-running everything is safe, and that is load-bearing

There is no migrations table. Nothing anywhere records which migration has been
applied to which database, so the design depends entirely on every migration
being re-runnable — and **all 26 are**, each one guarded with `IF NOT EXISTS`,
`IF EXISTS`, `CREATE OR REPLACE` or `ON CONFLICT`.

That is not an accident to be preserved by luck. **Before applying anything,
check the new migration is guarded the same way:**

```bash
for f in db/migrations/*.sql; do
  grep -qiE 'IF NOT EXISTS|IF EXISTS|CREATE OR REPLACE|ON CONFLICT' "$f" \
    || echo "NOT re-runnable: $f"
done
```

A migration that is not re-runnable breaks the loop for everybody, including a
cold start months from now. Fix it before it ships — usually one `IF NOT EXISTS`.

---

## 2. Apply

```bash
for f in db/migrations/*.sql; do
  echo "applying $f"
  psql "$TARGET" -v ON_ERROR_STOP=1 -q -f "$f" || break
done
```

`ON_ERROR_STOP=1` matters: without it psql reports success having skipped a
failed statement, and you get a half-applied schema that nothing records.

To apply only what is new, name the files. Re-running the earlier ones is
harmless, so prefer the whole loop unless it is slow.

---

## 3. Prove it landed — do not trust the exit code

State the specific thing the migration was supposed to change, and check it:

```sql
-- a new column
SELECT column_name FROM information_schema.columns
 WHERE table_schema='aptscore' AND table_name='<table>' AND column_name='<column>';

-- a new or replaced function
SELECT proname FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
 WHERE n.nspname='aptscore' AND proname='<function>';

-- a new dataset_versions row
SELECT dataset, data_as_of FROM aptscore.dataset_versions ORDER BY dataset;
```

**On both databases.** They drift silently otherwise, and the first symptom is
`verify-scoring-parity.mjs` comparing two different worlds and blaming the
scorer.

---

## 4. Things a migration often implies

- **New table feeding a report?** It needs a `dataset_versions` row and a
  threshold in `/api/cron/health`, or its staleness can only ever be noticed,
  never detected. Three tables sat outside that for weeks.
- **New column on `building_metrics`?** Check every function that deletes and
  re-inserts the row. `refresh_building_metrics` dropped `lat`, `lon` and
  `unit_count_effective` for exactly this reason, and 11,370 buildings lost
  their coordinates before a map made it visible. See migration 024.
- **Changed a scoring input?** That is `/rescore`, not this.
- **Changed data on production?** Building pages hold a 30 day ISR cache. Deploy
  or they serve the old numbers for a month.

---

## What to report back

- Which database or databases, by hostname
- Which migrations ran, and whether any were not re-runnable
- The verification query and its result, per target
- Anything from section 4 that this migration implies and has not been done
