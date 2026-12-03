CREATE TABLE game_rooms (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  host_id uuid NOT NULL REFERENCES accounts(id),
  status text NOT NULL CHECK (status IN ('waiting', 'playing', 'finished')) DEFAULT 'waiting',
  phase text NOT NULL CHECK (phase IN ('waiting', 'answering', 'revealed', 'finished')) DEFAULT 'waiting',
  round int NOT NULL DEFAULT 0,
  question_indexes int[] NOT NULL DEFAULT '{}',
  last_result jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz
);

CREATE TABLE game_players (
  room_id uuid NOT NULL REFERENCES game_rooms(id),
  account_id uuid NOT NULL REFERENCES accounts(id),
  score int NOT NULL DEFAULT 0,
  joined_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (room_id, account_id)
);

CREATE TABLE game_answers (
  room_id uuid NOT NULL REFERENCES game_rooms(id),
  round int NOT NULL,
  account_id uuid NOT NULL REFERENCES accounts(id),
  choice int NOT NULL CHECK (choice >= 0 AND choice <= 3),
  answered_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (room_id, round, account_id)
);
