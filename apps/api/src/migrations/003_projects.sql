CREATE TABLE projects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  description text NOT NULL DEFAULT '',
  mode text NOT NULL CHECK (mode IN ('public', 'internal')),
  status text NOT NULL CHECK (status IN ('active', 'completed')) DEFAULT 'active',
  created_by uuid NOT NULL REFERENCES accounts(id),
  retrospective text,
  created_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz
);

CREATE TABLE project_participants (
  project_id uuid NOT NULL REFERENCES projects(id),
  account_id uuid NOT NULL REFERENCES accounts(id),
  role text NOT NULL CHECK (role IN ('owner', 'member')),
  added_by uuid REFERENCES accounts(id),
  added_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (project_id, account_id)
);

CREATE TABLE tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES projects(id),
  title text NOT NULL,
  assignee_id uuid REFERENCES accounts(id),
  due_date date,
  status text NOT NULL CHECK (status IN ('todo', 'doing', 'done')) DEFAULT 'todo',
  depends_on uuid REFERENCES tasks(id),
  created_by uuid NOT NULL REFERENCES accounts(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX tasks_project ON tasks(project_id);
