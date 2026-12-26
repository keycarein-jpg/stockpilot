CREATE TABLE monitor_rows (
 workspace TEXT, revision INTEGER, company TEXT, sku TEXT, tag TEXT,
 stock INTEGER, threshold INTEGER, rate REAL, lead INTEGER, safety INTEGER,
 incoming INTEGER, committed INTEGER, updated TEXT, PRIMARY KEY(workspace,sku)
);
--> statement-breakpoint
CREATE VIEW monitor_source AS
WITH pending AS (
 SELECT w.id, l.value->>'$.sku' sku,
 sum(CASE WHEN o.value->>'$.type'='purchase' THEN max(0,coalesce(l.value->>'$.qty',0)-coalesce(l.value->>'$.fulfilled',0)) ELSE 0 END) incoming,
 sum(CASE WHEN o.value->>'$.type'='sales' THEN max(0,coalesce(l.value->>'$.qty',0)-coalesce(l.value->>'$.fulfilled',0)) ELSE 0 END) committed
 FROM inventory_workspace w,json_each(w.payload,'$.orders') o,json_each(o.value,'$.lines') l
 WHERE coalesce(o.value->>'$.cancelled',0)=0 GROUP BY w.id,l.value->>'$.sku'
)
SELECT w.id workspace,w.revision,CASE w.id WHEN 'shared' THEN 'Main account' ELSE
 coalesce(a.name,substr(w.id,instr(substr(w.id,7),':')+7)) END company,
 p.value->>'$.sku' sku,p.value->>'$.productTag' tag,p.value->>'$.stock' stock,
 p.value->>'$.stockAlert' threshold,coalesce((p.value->>'$.monthlySales')/30.0,(p.value->>'$.units')/15.0) rate,
 coalesce(p.value->>'$.lead',7) lead,coalesce(p.value->>'$.safety',5) safety,
 coalesce(q.incoming,0) incoming,coalesce(q.committed,0) committed,w.updated_at updated
 FROM inventory_workspace w JOIN json_each(w.payload,'$.products') p
 LEFT JOIN pending q ON q.id=w.id AND q.sku=p.value->>'$.sku'
 LEFT JOIN inventory_accounts a ON a.owner_id=w.updated_by AND substr(w.id,-length(a.id)-1)=':'||a.id
 WHERE coalesce(w.payload->>'$.demo',0)=0 AND coalesce(p.value->>'$.active',1)=1;
--> statement-breakpoint
CREATE TRIGGER stock_monitor_INSERT AFTER INSERT ON inventory_workspace BEGIN
 DELETE FROM monitor_rows WHERE workspace=NEW.id;
 INSERT OR REPLACE INTO monitor_rows SELECT * FROM monitor_source WHERE workspace=NEW.id;
END;
--> statement-breakpoint
CREATE TRIGGER stock_monitor_UPDATE AFTER UPDATE ON inventory_workspace BEGIN
 DELETE FROM monitor_rows WHERE workspace=NEW.id;
 INSERT OR REPLACE INTO monitor_rows SELECT * FROM monitor_source WHERE workspace=NEW.id;
END;
