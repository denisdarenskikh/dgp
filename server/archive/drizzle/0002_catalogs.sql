CREATE TABLE dgp_catalog_versions (
  id TEXT PRIMARY KEY NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('ksio','parcels')),
  base_id TEXT,
  created_at TEXT NOT NULL,
  published_at TEXT,
  parts INTEGER NOT NULL DEFAULT 0,
  features INTEGER NOT NULL DEFAULT 0
);
--> statement-breakpoint
CREATE TABLE dgp_catalog_parts (
  version_id TEXT NOT NULL REFERENCES dgp_catalog_versions(id),
  part INTEGER NOT NULL CHECK (part >= 0),
  hash TEXT NOT NULL,
  features INTEGER NOT NULL,
  named INTEGER NOT NULL,
  index_rows TEXT NOT NULL,
  PRIMARY KEY (version_id, part)
);
--> statement-breakpoint
CREATE TABLE dgp_catalog_heads (
  kind TEXT PRIMARY KEY NOT NULL,
  version_id TEXT NOT NULL REFERENCES dgp_catalog_versions(id)
);
