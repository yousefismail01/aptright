PG_BIN := $(shell brew --prefix)/opt/postgresql@16/bin
PSQL   := $(PG_BIN)/psql -v ON_ERROR_STOP=1 -d aptright
export PATH := $(PG_BIN):$(PATH)

.PHONY: help db-create db-tune db-migrate etl-download etl-update etl-load etl-refresh etl-bootstrap dev test typecheck

help:
	@grep -E '^[a-z-]+:.*?## .*$$' $(MAKEFILE_LIST) | sed 's/:.*## /\t/' | expand -t22

db-create: ## Create the aptright database
	$(PG_BIN)/createdb aptright 2>/dev/null || true

db-tune: ## Apply Postgres tuning for the ETL (see db/postgresql.tuning.conf)
	@grep -q postgresql.tuning.conf "$$(brew --prefix)/var/postgresql@16/postgresql.conf" || echo "include_if_exists = '$$(PWD)/db/postgresql.tuning.conf'" >> "$$(brew --prefix)/var/postgresql@16/postgresql.conf"
	brew services restart postgresql@16

db-migrate: db-create ## Apply all SQL migrations in order
	@for f in db/migrations/*.sql; do echo "applying $$f"; $(PSQL) -q -f $$f; done

etl-download: ## Download source CSVs, skipping any already present
	./etl/bootstrap.sh download-only

etl-update: ## Refresh from the city: re-download everything, reload, rebuild
	FORCE=--force ./etl/bootstrap.sh
	$(MAKE) etl-refresh

etl-load: ## Load downloaded CSVs into Postgres
	./etl/load_pluto.sh
	DATABASE_URL="postgres://$$(whoami)@127.0.0.1:5432/aptright" ./etl/load_rentstab.sh
	DATABASE_URL="postgres://$$(whoami)@127.0.0.1:5432/aptright" node scripts/load-location.mjs
	./etl/load.sh hpd_registrations
	./etl/load.sh hpd_violations

etl-refresh: ## Rebuild derived tables and print the coverage report
	node scripts/sync-scoring-weights.mjs
	$(PSQL) -c "SELECT * FROM aptright.refresh_all();"
	$(PSQL) -c "SELECT aptright.prune_violations(11);"
	$(PSQL) -c "SELECT aptright.refresh_effective_units();"
	$(PSQL) -c "SELECT aptright.refresh_weighted_load();"
	$(PSQL) -c "SELECT aptright.refresh_percentiles();"
	$(PSQL) -c "SELECT aptright.refresh_portfolios();"
	$(PSQL) -c "SELECT * FROM aptright.reconcile_dataset_versions();"
	node scripts/verify-scoring-parity.mjs

etl-bootstrap: db-migrate etl-download etl-load etl-refresh ## Full cold start
	@echo "bootstrap complete"

dev: ## Run API and web together
	pnpm -r --parallel dev

test: ## Run all package tests
	pnpm -r test

typecheck: ## Typecheck every package
	pnpm -r typecheck
