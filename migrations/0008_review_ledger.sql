ALTER TABLE comments ADD COLUMN hidden INTEGER NOT NULL DEFAULT 0;
ALTER TABLE eva_execution_logs ADD COLUMN input_tokens INTEGER;
ALTER TABLE eva_execution_logs ADD COLUMN output_tokens INTEGER;
