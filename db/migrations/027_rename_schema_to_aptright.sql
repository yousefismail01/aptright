-- The schema is called aptright now, like everything else.
--
-- ORDER MATTERS AND IT IS NOT THE FILENAME ORDER. Migrations 001-026 have been
-- rewritten to create everything in `aptright`, so on an existing database they
-- would build a second, empty schema beside the real one and this rename would
-- then fail because the target already exists. On a database that still holds
-- `aptscore`, run THIS FILE FIRST, then the whole set in order.
--
-- On a cold start the guard below makes it a no-op: 001 has already created
-- `aptright`, there is no `aptscore`, and nothing happens.
--
-- WHY THIS IS A CUTOVER RATHER THAN A RENAME. ALTER SCHEMA does not rewrite the
-- bodies of stored functions. Every refresh_* function still says
-- `aptscore.violation_scored` the instant this runs, and every one of them
-- breaks until the migrations that define them are reapplied. The live site
-- breaks too, until it is redeployed with queries naming the new schema. Expect
-- a few minutes of 500s between the rename and the deploy; there is no way to
-- have none without a compatibility shim, and the outage was accepted.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'aptscore')
     AND NOT EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'aptright') THEN
    ALTER SCHEMA aptscore RENAME TO aptright;
    RAISE NOTICE 'renamed schema aptscore to aptright';
  END IF;
END $$;
