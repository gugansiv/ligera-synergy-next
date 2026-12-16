CREATE TABLE IF NOT EXISTS signage_records (
  pathname text PRIMARY KEY,
  body text NOT NULL,
  etag uuid NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz,
  CHECK (length(pathname) BETWEEN 1 AND 1024)
);
CREATE INDEX IF NOT EXISTS signage_records_expiry ON signage_records(expires_at) WHERE expires_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS signage_records_prefix ON signage_records(pathname text_pattern_ops);
CREATE TABLE IF NOT EXISTS signage_usage (
  bucket timestamptz NOT NULL,
  metric text NOT NULL,
  total bigint NOT NULL DEFAULT 0,
  PRIMARY KEY (bucket, metric)
);
