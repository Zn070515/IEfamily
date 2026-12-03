ALTER TABLE asset_versions DROP CONSTRAINT asset_versions_kind_check;
ALTER TABLE asset_versions ADD CONSTRAINT asset_versions_kind_check
  CHECK (kind IN ('link', 'text', 'file'));

CREATE TABLE asset_files (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  asset_id uuid NOT NULL REFERENCES assets(id),
  version int NOT NULL,
  original_name text NOT NULL,
  mime text NOT NULL,
  bytes int NOT NULL,
  storage_key text NOT NULL UNIQUE,
  sha256 text NOT NULL,
  created_by uuid NOT NULL REFERENCES accounts(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (asset_id, version)
);

CREATE INDEX asset_files_asset ON asset_files(asset_id);
