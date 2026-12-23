CREATE TABLE IF NOT EXISTS inventory_accounts (
  owner_id TEXT NOT NULL,
  id TEXT NOT NULL,
  name TEXT NOT NULL,
  name_key TEXT NOT NULL,
  PRIMARY KEY (owner_id, id),
  UNIQUE (owner_id, name_key)
);
