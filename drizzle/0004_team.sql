CREATE TABLE stockpilot_owner (slot INTEGER PRIMARY KEY CHECK(slot=1), identity TEXT NOT NULL);
INSERT INTO stockpilot_owner SELECT 1,min(updated_by) FROM inventory_workspace HAVING count(DISTINCT updated_by)=1;
CREATE TABLE stockpilot_members (
 id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL,
 role TEXT NOT NULL CHECK(role IN ('manager','viewer')), companies TEXT NOT NULL,
 identity TEXT UNIQUE, invitation TEXT UNIQUE, expires INTEGER NOT NULL
);
