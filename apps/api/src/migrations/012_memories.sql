CREATE TABLE memories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text NOT NULL CHECK (kind IN ('mentor', 'game')),
  source_type text NOT NULL CHECK (source_type IN ('connection', 'game_room')),
  source_id uuid NOT NULL,
  title text NOT NULL,
  summary text NOT NULL,
  created_by uuid NOT NULL REFERENCES accounts(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (source_type, source_id)
);

CREATE TABLE memory_participants (
  memory_id uuid NOT NULL REFERENCES memories(id),
  account_id uuid NOT NULL REFERENCES accounts(id),
  PRIMARY KEY (memory_id, account_id)
);

CREATE INDEX memories_created ON memories(created_at);
