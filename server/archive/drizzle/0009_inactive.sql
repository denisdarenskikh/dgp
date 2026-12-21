-- Presence of a row marks an existing registry entry inactive; its check and attachments are retained.
CREATE TABLE IF NOT EXISTS dgp_registry_inactive (
  record_id TEXT PRIMARY KEY NOT NULL REFERENCES dgp_registry(record_id),
  base_version INTEGER NOT NULL,
  marked_at TEXT NOT NULL,
  marked_by TEXT NOT NULL
);
