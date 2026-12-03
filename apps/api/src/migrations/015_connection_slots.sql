CREATE TABLE connection_slots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  connection_id uuid NOT NULL REFERENCES connections(id),
  proposed_by uuid NOT NULL REFERENCES accounts(id),
  starts_at timestamptz NOT NULL,
  minutes int NOT NULL DEFAULT 60 CHECK (minutes BETWEEN 15 AND 480),
  status text NOT NULL CHECK (status IN ('proposed', 'confirmed', 'declined')) DEFAULT 'proposed',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX connection_slots_conn ON connection_slots(connection_id);
