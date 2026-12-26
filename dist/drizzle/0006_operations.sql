ALTER TABLE inventory_workspace ADD COLUMN editor TEXT;
--> statement-breakpoint
ALTER TABLE inventory_workspace ADD COLUMN action_note TEXT;
--> statement-breakpoint
CREATE TABLE ops_history(workspace TEXT,rev INTEGER,stamp TEXT,actor TEXT,note TEXT,previous TEXT,PRIMARY KEY(workspace,rev));
--> statement-breakpoint
CREATE TABLE ops_policy(workspace TEXT PRIMARY KEY,enabled INTEGER);
--> statement-breakpoint
CREATE TABLE ops_queue(id TEXT PRIMARY KEY,workspace TEXT,base INTEGER,actor TEXT,identity TEXT,stamp TEXT,note TEXT,payload TEXT);
--> statement-breakpoint
CREATE TRIGGER ops_first AFTER INSERT ON inventory_workspace BEGIN
 INSERT INTO ops_history VALUES(NEW.id,NEW.revision,NEW.updated_at,NEW.editor,NEW.action_note,'{"products":[],"moves":[],"orders":[],"contacts":[],"transfers":[],"warehouses":[{"id":"main","name":"Main Warehouse","code":"MAIN"}]}');
END;
--> statement-breakpoint
CREATE TRIGGER ops_save AFTER UPDATE OF payload ON inventory_workspace BEGIN
 INSERT INTO ops_history VALUES(NEW.id,NEW.revision,NEW.updated_at,NEW.editor,NEW.action_note,OLD.payload);
 UPDATE ops_history SET previous=NULL WHERE workspace=NEW.id AND rev=NEW.revision-20;
 DELETE FROM ops_queue WHERE workspace=NEW.id AND base<NEW.revision-20;
END;
