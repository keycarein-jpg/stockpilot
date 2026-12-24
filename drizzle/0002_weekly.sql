CREATE TABLE weekly_schedule (
 workspace TEXT PRIMARY KEY, owner TEXT NOT NULL, recipient TEXT NOT NULL,
 weekday INTEGER NOT NULL, enabled INTEGER NOT NULL, changed TEXT NOT NULL
);
CREATE TABLE weekly_rows (
 owner TEXT NOT NULL, company TEXT, workspace TEXT NOT NULL, revision INTEGER NOT NULL, kind TEXT NOT NULL,
 sku TEXT, product TEXT, color TEXT, qty INTEGER, event_time TEXT, action TEXT
);
CREATE INDEX weekly_lookup ON weekly_rows(workspace);


CREATE TRIGGER report_weekly_schedule_INSERT AFTER INSERT ON weekly_schedule
BEGIN
 DELETE FROM weekly_rows WHERE owner=NEW.owner;
 INSERT INTO weekly_rows
 SELECT s.owner, CASE w.id WHEN 'shared' THEN 'Main account' WHEN s.workspace||'keyzone' THEN 'Keyzone' WHEN s.workspace||'stellar-drive' THEN 'Stellar Drive' ELSE a.name END,
 w.id,w.revision,'stock',p.value->>'$.sku',p.value->>'$.name',p.value->>'$.color',p.value->>'$.stock',NULL,NULL
 FROM weekly_schedule s JOIN inventory_workspace w ON (w.id='shared' OR substr(w.id,1,length(s.workspace))=s.workspace)
 LEFT JOIN inventory_accounts a ON a.owner_id=s.owner AND w.id=s.workspace||a.id,
 json_each(w.payload,'$.products') p
 WHERE s.workspace=NEW.workspace AND s.enabled=1 AND coalesce(json_extract(w.payload,'$.demo'),0)=0 AND p.type='object' ;
 INSERT INTO weekly_rows
 SELECT s.owner, CASE w.id WHEN 'shared' THEN 'Main account' WHEN s.workspace||'keyzone' THEN 'Keyzone' WHEN s.workspace||'stellar-drive' THEN 'Stellar Drive' ELSE a.name END,
 w.id,w.revision,'move',p.value->>'$.sku',NULL,NULL,p.value->>'$.delta',p.value->>'$.date',p.value->>'$.type'
 FROM weekly_schedule s JOIN inventory_workspace w ON (w.id='shared' OR substr(w.id,1,length(s.workspace))=s.workspace)
 LEFT JOIN inventory_accounts a ON a.owner_id=s.owner AND w.id=s.workspace||a.id,
 json_each(w.payload,'$.moves') p
 WHERE s.workspace=NEW.workspace AND s.enabled=1 AND coalesce(json_extract(w.payload,'$.demo'),0)=0 AND p.type='object' AND julianday(p.value->>'$.date')>=julianday('now','-9 days');
END;

CREATE TRIGGER report_weekly_schedule_UPDATE AFTER UPDATE ON weekly_schedule
BEGIN
 DELETE FROM weekly_rows WHERE owner=NEW.owner;
 INSERT INTO weekly_rows
 SELECT s.owner, CASE w.id WHEN 'shared' THEN 'Main account' WHEN s.workspace||'keyzone' THEN 'Keyzone' WHEN s.workspace||'stellar-drive' THEN 'Stellar Drive' ELSE a.name END,
 w.id,w.revision,'stock',p.value->>'$.sku',p.value->>'$.name',p.value->>'$.color',p.value->>'$.stock',NULL,NULL
 FROM weekly_schedule s JOIN inventory_workspace w ON (w.id='shared' OR substr(w.id,1,length(s.workspace))=s.workspace)
 LEFT JOIN inventory_accounts a ON a.owner_id=s.owner AND w.id=s.workspace||a.id,
 json_each(w.payload,'$.products') p
 WHERE s.workspace=NEW.workspace AND s.enabled=1 AND coalesce(json_extract(w.payload,'$.demo'),0)=0 AND p.type='object' ;
 INSERT INTO weekly_rows
 SELECT s.owner, CASE w.id WHEN 'shared' THEN 'Main account' WHEN s.workspace||'keyzone' THEN 'Keyzone' WHEN s.workspace||'stellar-drive' THEN 'Stellar Drive' ELSE a.name END,
 w.id,w.revision,'move',p.value->>'$.sku',NULL,NULL,p.value->>'$.delta',p.value->>'$.date',p.value->>'$.type'
 FROM weekly_schedule s JOIN inventory_workspace w ON (w.id='shared' OR substr(w.id,1,length(s.workspace))=s.workspace)
 LEFT JOIN inventory_accounts a ON a.owner_id=s.owner AND w.id=s.workspace||a.id,
 json_each(w.payload,'$.moves') p
 WHERE s.workspace=NEW.workspace AND s.enabled=1 AND coalesce(json_extract(w.payload,'$.demo'),0)=0 AND p.type='object' AND julianday(p.value->>'$.date')>=julianday('now','-9 days');
END;

CREATE TRIGGER report_inventory_workspace_INSERT AFTER INSERT ON inventory_workspace
BEGIN
 DELETE FROM weekly_rows WHERE workspace=NEW.id;
 INSERT INTO weekly_rows
 SELECT s.owner, CASE w.id WHEN 'shared' THEN 'Main account' WHEN s.workspace||'keyzone' THEN 'Keyzone' WHEN s.workspace||'stellar-drive' THEN 'Stellar Drive' ELSE a.name END,
 w.id,w.revision,'stock',p.value->>'$.sku',p.value->>'$.name',p.value->>'$.color',p.value->>'$.stock',NULL,NULL
 FROM weekly_schedule s JOIN inventory_workspace w ON (w.id='shared' OR substr(w.id,1,length(s.workspace))=s.workspace)
 LEFT JOIN inventory_accounts a ON a.owner_id=s.owner AND w.id=s.workspace||a.id,
 json_each(w.payload,'$.products') p
 WHERE w.id=NEW.id AND s.enabled=1 AND coalesce(json_extract(w.payload,'$.demo'),0)=0 AND p.type='object' ;
 INSERT INTO weekly_rows
 SELECT s.owner, CASE w.id WHEN 'shared' THEN 'Main account' WHEN s.workspace||'keyzone' THEN 'Keyzone' WHEN s.workspace||'stellar-drive' THEN 'Stellar Drive' ELSE a.name END,
 w.id,w.revision,'move',p.value->>'$.sku',NULL,NULL,p.value->>'$.delta',p.value->>'$.date',p.value->>'$.type'
 FROM weekly_schedule s JOIN inventory_workspace w ON (w.id='shared' OR substr(w.id,1,length(s.workspace))=s.workspace)
 LEFT JOIN inventory_accounts a ON a.owner_id=s.owner AND w.id=s.workspace||a.id,
 json_each(w.payload,'$.moves') p
 WHERE w.id=NEW.id AND s.enabled=1 AND coalesce(json_extract(w.payload,'$.demo'),0)=0 AND p.type='object' AND julianday(p.value->>'$.date')>=julianday('now','-9 days');
END;

CREATE TRIGGER report_inventory_workspace_UPDATE AFTER UPDATE ON inventory_workspace
BEGIN
 DELETE FROM weekly_rows WHERE workspace=NEW.id;
 INSERT INTO weekly_rows
 SELECT s.owner, CASE w.id WHEN 'shared' THEN 'Main account' WHEN s.workspace||'keyzone' THEN 'Keyzone' WHEN s.workspace||'stellar-drive' THEN 'Stellar Drive' ELSE a.name END,
 w.id,w.revision,'stock',p.value->>'$.sku',p.value->>'$.name',p.value->>'$.color',p.value->>'$.stock',NULL,NULL
 FROM weekly_schedule s JOIN inventory_workspace w ON (w.id='shared' OR substr(w.id,1,length(s.workspace))=s.workspace)
 LEFT JOIN inventory_accounts a ON a.owner_id=s.owner AND w.id=s.workspace||a.id,
 json_each(w.payload,'$.products') p
 WHERE w.id=NEW.id AND s.enabled=1 AND coalesce(json_extract(w.payload,'$.demo'),0)=0 AND p.type='object' ;
 INSERT INTO weekly_rows
 SELECT s.owner, CASE w.id WHEN 'shared' THEN 'Main account' WHEN s.workspace||'keyzone' THEN 'Keyzone' WHEN s.workspace||'stellar-drive' THEN 'Stellar Drive' ELSE a.name END,
 w.id,w.revision,'move',p.value->>'$.sku',NULL,NULL,p.value->>'$.delta',p.value->>'$.date',p.value->>'$.type'
 FROM weekly_schedule s JOIN inventory_workspace w ON (w.id='shared' OR substr(w.id,1,length(s.workspace))=s.workspace)
 LEFT JOIN inventory_accounts a ON a.owner_id=s.owner AND w.id=s.workspace||a.id,
 json_each(w.payload,'$.moves') p
 WHERE w.id=NEW.id AND s.enabled=1 AND coalesce(json_extract(w.payload,'$.demo'),0)=0 AND p.type='object' AND julianday(p.value->>'$.date')>=julianday('now','-9 days');
END;
