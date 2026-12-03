CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE INDEX IF NOT EXISTS accounts_display_trgm ON accounts USING gin (display_name gin_trgm_ops);
CREATE INDEX IF NOT EXISTS accounts_username_trgm ON accounts USING gin (username gin_trgm_ops);
CREATE INDEX IF NOT EXISTS accounts_title_trgm ON accounts USING gin (title gin_trgm_ops);
CREATE INDEX IF NOT EXISTS member_cards_headline_trgm ON member_cards USING gin (headline gin_trgm_ops);
CREATE INDEX IF NOT EXISTS projects_title_trgm ON projects USING gin (title gin_trgm_ops);
CREATE INDEX IF NOT EXISTS assets_title_trgm ON assets USING gin (title gin_trgm_ops);
CREATE INDEX IF NOT EXISTS asset_versions_content_trgm ON asset_versions USING gin (content gin_trgm_ops);
CREATE INDEX IF NOT EXISTS memories_title_trgm ON memories USING gin (title gin_trgm_ops);
CREATE INDEX IF NOT EXISTS memory_contributions_summary_trgm
  ON memory_contributions USING gin (summary gin_trgm_ops);
CREATE INDEX IF NOT EXISTS handovers_title_trgm ON handover_packages USING gin (project_title gin_trgm_ops);
CREATE INDEX IF NOT EXISTS handovers_summary_trgm ON handover_packages USING gin (summary gin_trgm_ops);
CREATE INDEX IF NOT EXISTS anchors_title_trgm ON anchors USING gin (title gin_trgm_ops);
CREATE INDEX IF NOT EXISTS anchors_description_trgm ON anchors USING gin (description gin_trgm_ops);
