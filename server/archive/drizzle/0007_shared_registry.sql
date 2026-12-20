CREATE TABLE dgp_registry (
  registry_number INTEGER PRIMARY KEY,
  record_id TEXT NOT NULL UNIQUE REFERENCES dgp_checks(id),
  seed TEXT UNIQUE,
  case_number TEXT UNIQUE
);
--> statement-breakpoint
CREATE TABLE dgp_registry_initializations (
  version INTEGER PRIMARY KEY
);
