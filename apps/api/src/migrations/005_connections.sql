CREATE TABLE member_cards (
  account_id uuid PRIMARY KEY REFERENCES accounts(id),
  headline text NOT NULL DEFAULT '',
  skills text[] NOT NULL DEFAULT '{}',
  bio text NOT NULL DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE connections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  from_id uuid NOT NULL REFERENCES accounts(id),
  to_id uuid NOT NULL REFERENCES accounts(id),
  topic text NOT NULL,
  message text NOT NULL DEFAULT '',
  status text NOT NULL CHECK (status IN ('invited', 'accepted', 'declined', 'completed', 'cancelled')) DEFAULT 'invited',
  note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  responded_at timestamptz,
  completed_at timestamptz
);

CREATE INDEX connections_to ON connections(to_id, status);
CREATE INDEX connections_from ON connections(from_id, status);
