CREATE TABLE modules (
  code text PRIMARY KEY,
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  implemented boolean NOT NULL DEFAULT true,
  sort_hint int NOT NULL DEFAULT 100
);

CREATE TABLE department_layouts (
  department_code text PRIMARY KEY REFERENCES departments(code),
  modules jsonb NOT NULL,
  version int NOT NULL DEFAULT 1,
  updated_by uuid REFERENCES accounts(id),
  updated_at timestamptz NOT NULL DEFAULT now()
);
