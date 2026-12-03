CREATE TABLE account_openids (
  openid text PRIMARY KEY,
  account_id uuid NOT NULL UNIQUE REFERENCES accounts(id),
  bound_at timestamptz NOT NULL DEFAULT now()
);
