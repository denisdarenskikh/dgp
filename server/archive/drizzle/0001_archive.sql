CREATE TABLE dgp_checks (
    id TEXT PRIMARY KEY NOT NULL,
    edit_hash TEXT NOT NULL,
    revision INTEGER NOT NULL CHECK (revision > 0),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    payload TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX dgp_checks_created ON dgp_checks(created_at DESC, id DESC);
--> statement-breakpoint
CREATE TABLE dgp_creation_limits (
    hour INTEGER NOT NULL,
    network TEXT NOT NULL,
    attempts INTEGER NOT NULL,
    PRIMARY KEY (hour, network)
);
