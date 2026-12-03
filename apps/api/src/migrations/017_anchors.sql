-- Shared business anchors: lightweight grouping of links across contexts.
-- Ownership of anchors and their termination rules are still open (U-05);
-- this preview version deliberately has no tenant/owner lifecycle.
CREATE TABLE anchors (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  description text NOT NULL DEFAULT '',
  created_by uuid NOT NULL REFERENCES accounts(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE anchor_links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  anchor_id uuid NOT NULL REFERENCES anchors(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('project', 'memory', 'handover', 'asset', 'external')),
  ref_id uuid,
  url text,
  label text NOT NULL,
  created_by uuid NOT NULL REFERENCES accounts(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (
    (kind = 'external' AND url IS NOT NULL AND ref_id IS NULL)
    OR (kind <> 'external' AND ref_id IS NOT NULL AND url IS NULL)
  )
);

CREATE INDEX anchor_links_anchor ON anchor_links(anchor_id);
