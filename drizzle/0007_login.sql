ALTER TABLE stockpilot_members ADD COLUMN permissions TEXT NOT NULL DEFAULT '[]';
--> statement-breakpoint
CREATE TABLE sp_login(identity TEXT PRIMARY KEY,email TEXT UNIQUE NOT NULL,salt TEXT NOT NULL, verifier TEXT NOT NULL, member TEXT UNIQUE REFERENCES stockpilot_members(id) ON DELETE CASCADE);
--> statement-breakpoint
CREATE TABLE sp_session(token TEXT PRIMARY KEY, identity TEXT NOT NULL REFERENCES sp_login(identity) ON DELETE CASCADE, expires INTEGER NOT NULL);
--> statement-breakpoint
CREATE INDEX sp_expiry ON sp_session(expires);
--> statement-breakpoint
CREATE TABLE sp_attempt(bucket TEXT PRIMARY KEY, until_ms INTEGER NOT NULL, hits INTEGER NOT NULL);
--> statement-breakpoint
CREATE TRIGGER sp_activate AFTER INSERT ON sp_login WHEN NEW.member IS NOT NULL BEGIN
 UPDATE stockpilot_members SET identity=NEW.identity,invitation=NULL WHERE id=NEW.member AND identity IS NULL;
END;
--> statement-breakpoint
CREATE TRIGGER sp_revoke BEFORE DELETE ON stockpilot_members BEGIN
 DELETE FROM sp_session WHERE identity=OLD.identity;
 DELETE FROM sp_login WHERE member=OLD.id;
 DELETE FROM ops_queue WHERE identity=OLD.identity;
END;
--> statement-breakpoint
CREATE TRIGGER sp_change AFTER UPDATE OF role,companies,permissions ON stockpilot_members BEGIN
 DELETE FROM sp_session WHERE identity=OLD.identity;
 DELETE FROM ops_queue WHERE identity=OLD.identity;
END;
