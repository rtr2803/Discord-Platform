CREATE TABLE eva_config(id INTEGER PRIMARY KEY CHECK(id=1),enabled INTEGER NOT NULL DEFAULT 0,model TEXT NOT NULL DEFAULT '@cf/meta/llama-3.2-3b-instruct',daily_limit INTEGER NOT NULL DEFAULT 12,user_limit INTEGER NOT NULL DEFAULT 3 CHECK(user_limit BETWEEN 1 AND 3),input_limit INTEGER NOT NULL DEFAULT 3000,output_limit INTEGER NOT NULL DEFAULT 650,monthly_budget INTEGER NOT NULL DEFAULT 0 CHECK(monthly_budget=0));
INSERT INTO eva_config(id) VALUES(1);
CREATE TABLE eva_briefings(cache_key TEXT PRIMARY KEY,day TEXT NOT NULL,market TEXT NOT NULL,payload TEXT NOT NULL,created_at TEXT NOT NULL);
CREATE TABLE eva_execution_logs(id TEXT PRIMARY KEY,user_id TEXT REFERENCES users ON DELETE SET NULL,day TEXT NOT NULL,cache_key TEXT NOT NULL,market TEXT NOT NULL,model TEXT NOT NULL,called INTEGER NOT NULL,status TEXT NOT NULL,start INTEGER NOT NULL,finish INTEGER,input_bound INTEGER NOT NULL DEFAULT 0,output_cap INTEGER NOT NULL DEFAULT 0,estimated_cost INTEGER NOT NULL DEFAULT 0,reason TEXT);
CREATE INDEX eva_user_day ON eva_execution_logs(user_id,day,status);
CREATE INDEX eva_provider_day ON eva_execution_logs(day,called);
CREATE UNIQUE INDEX eva_one_job ON eva_execution_logs(cache_key) WHERE status='pending' AND called=1;
CREATE UNIQUE INDEX eva_one_receipt ON eva_execution_logs(user_id,day,cache_key) WHERE status IN ('pending','success');
CREATE INDEX eva_active ON eva_execution_logs(status,start);
CREATE TRIGGER eva_reserve BEFORE INSERT ON eva_execution_logs WHEN NEW.status='pending' BEGIN
 SELECT CASE WHEN (SELECT COUNT(*) FROM eva_execution_logs WHERE user_id=NEW.user_id AND day=NEW.day AND status IN ('pending','success')) >= (SELECT user_limit FROM eva_config) THEN RAISE(ABORT,'user_quota') END;
 SELECT CASE WHEN NEW.called=1 AND (SELECT COUNT(*) FROM eva_execution_logs WHERE day=NEW.day AND called=1) >= (SELECT daily_limit FROM eva_config) THEN RAISE(ABORT,'global_quota') END;
 SELECT CASE WHEN EXISTS(SELECT 1 FROM eva_execution_logs WHERE user_id=NEW.user_id AND status='pending') OR (SELECT COUNT(*) FROM eva_execution_logs WHERE status='pending' AND called=1)>=2 THEN RAISE(ABORT,'busy') END;
 SELECT CASE WHEN NEW.estimated_cost != 0 OR (NEW.called=1 AND (SELECT enabled FROM eva_config)=0) THEN RAISE(ABORT,'disabled') END;
END;
