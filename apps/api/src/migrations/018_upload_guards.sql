ALTER TABLE asset_files
  ADD CONSTRAINT asset_files_bytes_positive CHECK (bytes > 0);

ALTER TABLE asset_files
  ADD CONSTRAINT asset_files_name_length CHECK (char_length(original_name) BETWEEN 1 AND 200);

CREATE INDEX asset_files_uploader ON asset_files(created_by, created_at);
