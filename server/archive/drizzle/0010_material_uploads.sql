-- Store large folder indexes one item per row; the published folder points at one sealed revision.
CREATE TABLE dgp_material_drafts (
    id TEXT PRIMARY KEY NOT NULL,
    scheme TEXT NOT NULL,
    base_revision INTEGER NOT NULL,
    count INTEGER NOT NULL DEFAULT 0,
    bytes INTEGER NOT NULL DEFAULT 0,
    sealed INTEGER NOT NULL DEFAULT 0
);
--> statement-breakpoint
CREATE TABLE dgp_material_draft_files (
    draft TEXT NOT NULL REFERENCES dgp_material_drafts(id) ON DELETE CASCADE,
    ordinal INTEGER NOT NULL,
    path_key TEXT NOT NULL,
    path TEXT NOT NULL,
    sha TEXT NOT NULL,
    size INTEGER NOT NULL,
    type TEXT NOT NULL,
    PRIMARY KEY (draft,ordinal),
    UNIQUE (draft,path_key)
);
