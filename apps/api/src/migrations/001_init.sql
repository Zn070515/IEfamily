CREATE TABLE departments (
  code text PRIMARY KEY,
  name text NOT NULL,
  board text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('department', 'unit'))
);

CREATE TABLE accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  display_name text NOT NULL,
  username text NOT NULL UNIQUE,
  password_hash text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('member', 'observer', 'admin')),
  department_code text REFERENCES departments(code),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE memberships (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES accounts(id),
  department_code text NOT NULL REFERENCES departments(code),
  status text NOT NULL CHECK (status IN ('pending', 'active', 'ended')),
  verified_by uuid REFERENCES accounts(id),
  starts_at timestamptz,
  ends_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  ended_at timestamptz
);

CREATE UNIQUE INDEX one_active_membership
  ON memberships(account_id) WHERE status = 'active';

CREATE TABLE work_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  department_code text NOT NULL REFERENCES departments(code),
  title text NOT NULL,
  visibility text NOT NULL CHECK (visibility IN ('normal', 'internal')),
  created_by uuid NOT NULL REFERENCES accounts(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE audit_log (
  id bigserial PRIMARY KEY,
  actor_id uuid REFERENCES accounts(id),
  action text NOT NULL,
  target_type text NOT NULL,
  target_id text NOT NULL,
  detail jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
