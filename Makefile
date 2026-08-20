PG_BIN := $(shell brew --prefix)/opt/postgresql@16/bin
PSQL   := $(PG_BIN)/psql -v ON_ERROR_STOP=1 -d aptscore
export PATH := $(PG_BIN):$(PATH)

.PHONY: help db-create db-tune db-migrate etl-download etl-load etl-refresh etl-bootstrap dev test typecheck

help:
	@grep -E '^[a-z-]+:.*?## .*$$' $(MAKEFILE_LIST) | sed 's/:.*## /\t/' | expand -t22

db-create: ## Create the aptscore database
	$(PG_BIN)/createdb aptscore 2>/dev/null || true

db-tune: ## Apply Postgres tuning for the ETL (see db/postgresql.tuning.conf)
	@grep -q postgresql.tuning.conf "$$(brew --prefix)/var/postgresql@16/postgresql.conf" || echo "include_if_exists = '$$(PWD)/db/postgresql.tuning.conf'" >> "$$(brew --prefix)/var/postgresql@16/postgresql.conf"
	brew services restart postgresql@16

db-migrate: db-create ## Apply all SQL migrations in order
	@for f in db/migrations/*.sql; do echo "applying $$f"; $(PSQL) -q -f $$f; done

etl-download: ## Download source CSVs (parallel, stall-tolerant)
	./etl/download.sh pluto_latest      64uk-42ks unitsres       & \
	./etl/download.sh hpd_registrations tesw-yqqr registrationid & \
	./etl/download.sh hpd_contacts      feu5-w2e2 registrationid & \
	./etl/download.sh hpd_violations    wvxf-dwi5 violationid    & \
	wait

etl-load: ## Load downloaded CSVs into Postgres
	./etl/load_pluto.sh
	./etl/load.sh hpd_registrations
	./etl/load.sh hpd_violations

etl-refresh: ## Rebuild derived tables and print the coverage report
	$(PSQL) -c "SELECT * FROM aptscore.refresh_all();"

etl-bootstrap: db-migrate etl-download etl-load etl-refresh ## Full cold start
	@echo "bootstrap complete"

dev: ## Run API and web together
	pnpm -r --parallel dev

test: ## Run all package tests
	pnpm -r test

typecheck: ## Typecheck every package
	pnpm -r typecheck
