-- Tables are also initialized lazily by the scanner when the hosted runner starts.
-- Run this migration explicitly when preparing the production database.
CREATE TABLE IF NOT EXISTS deals (
 id BIGSERIAL PRIMARY KEY, source TEXT NOT NULL, source_id TEXT NOT NULL, dedupe_key TEXT NOT NULL,
 title TEXT NOT NULL, deal_url TEXT NOT NULL, product_url TEXT, image_url TEXT, source_category TEXT,
 matched_category TEXT, merchant TEXT, seller TEXT, price NUMERIC(12,2), market_price NUMERIC(12,2),
 market_source TEXT, discount_pct NUMERIC(5,1), currency TEXT NOT NULL DEFAULT 'EUR', condition TEXT,
 availability TEXT, shipping TEXT, ships_to_germany TEXT NOT NULL DEFAULT 'unknown', asin TEXT, ean TEXT,
 model TEXT, price_history JSONB, verification_status TEXT NOT NULL DEFAULT 'unverified', verification_notes TEXT,
 purchase_status TEXT NOT NULL DEFAULT 'disabled', qualifies BOOLEAN NOT NULL DEFAULT FALSE, reject_reason TEXT,
 alerted_at TIMESTAMPTZ, alert_error TEXT, published_at TIMESTAMPTZ,
 first_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 UNIQUE(source,source_id)
);
CREATE INDEX IF NOT EXISTS deals_dedupe_key_idx ON deals(dedupe_key);
CREATE TABLE IF NOT EXISTS scans (
 id BIGSERIAL PRIMARY KEY, trigger TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'running', started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 finished_at TIMESTAMPTZ, items_seen INT NOT NULL DEFAULT 0, new_items INT NOT NULL DEFAULT 0, qualifying INT NOT NULL DEFAULT 0,
 alerts_sent INT NOT NULL DEFAULT 0, errors INT NOT NULL DEFAULT 0, error TEXT
);
CREATE TABLE IF NOT EXISTS scan_events (
 id BIGSERIAL PRIMARY KEY, scan_id BIGINT NOT NULL REFERENCES scans(id), source TEXT NOT NULL, kind TEXT NOT NULL,
 message TEXT, items INT, duration_ms INT, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
