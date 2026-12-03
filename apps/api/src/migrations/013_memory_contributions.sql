ALTER TABLE memories ADD COLUMN occurred_at timestamptz;

UPDATE memories SET occurred_at = created_at;

ALTER TABLE memories ALTER COLUMN occurred_at SET NOT NULL;

CREATE TABLE memory_contributions (
  memory_id uuid NOT NULL REFERENCES memories(id),
  account_id uuid NOT NULL REFERENCES accounts(id),
  summary text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (memory_id, account_id)
);

INSERT INTO memory_contributions (memory_id, account_id, summary, created_at)
SELECT id, created_by, summary, created_at FROM memories;

ALTER TABLE memories DROP COLUMN summary;
