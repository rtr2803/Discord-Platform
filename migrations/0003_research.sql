CREATE TABLE macro_sources(id TEXT PRIMARY KEY,name TEXT NOT NULL,url TEXT NOT NULL,enabled INTEGER NOT NULL DEFAULT 1,last_success TEXT,last_error TEXT);
INSERT INTO macro_sources(id,name,url) VALUES('bls','U.S. Bureau of Labor Statistics','https://www.bls.gov/'),('ecb','European Central Bank','https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/index.en.html');
CREATE TABLE ingestion_runs(source_id TEXT REFERENCES macro_sources,day TEXT NOT NULL,status TEXT NOT NULL,PRIMARY KEY(source_id,day));
CREATE TABLE macro_events(id TEXT PRIMARY KEY,title TEXT NOT NULL,country TEXT NOT NULL,currency TEXT NOT NULL,section TEXT NOT NULL,period TEXT,release_at TEXT,published_at TEXT,observed_at TEXT NOT NULL,previous TEXT,consensus TEXT,actual TEXT,revision TEXT,unit TEXT,importance TEXT NOT NULL,source_id TEXT NOT NULL REFERENCES macro_sources,analysis TEXT NOT NULL DEFAULT '{}');
CREATE INDEX event_calendar ON macro_events(release_at,currency);
CREATE INDEX event_observation ON macro_events(observed_at DESC);
CREATE TABLE macro_news_items(id TEXT PRIMARY KEY,title TEXT NOT NULL,body TEXT NOT NULL,source_id TEXT NOT NULL REFERENCES macro_sources,published_at TEXT NOT NULL);
CREATE TABLE market_snapshots(id TEXT PRIMARY KEY,day TEXT NOT NULL,created_at TEXT NOT NULL,as_of TEXT NOT NULL,quotes TEXT NOT NULL,facts TEXT NOT NULL,sources TEXT NOT NULL);
CREATE INDEX snapshot_latest ON market_snapshots(created_at DESC);
