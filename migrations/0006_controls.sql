CREATE TABLE member_controls(user_id TEXT PRIMARY KEY REFERENCES users ON DELETE CASCADE,suspended INTEGER NOT NULL DEFAULT 0,role_ceiling TEXT NOT NULL DEFAULT 'administrator');
CREATE INDEX oauth_expiry ON oauth_states(expires);
CREATE INDEX rate_expiry ON rate_windows(expires);
CREATE INDEX quota_retention ON eva_execution_logs(day);
CREATE INDEX briefing_retention ON eva_briefings(day);
INSERT INTO admin_settings(key,value) VALUES('community_posting','on'),('competition_submissions','on');
