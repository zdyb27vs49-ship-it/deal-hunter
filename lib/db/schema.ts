import { boolean, integer, jsonb, numeric, pgTable, serial, text, timestamp, unique } from 'drizzle-orm/pg-core'

export type PriceHistory = {
  source: 'keepa'
  current?: number
  avg90?: number
  min90?: number
  max90?: number
}

export const deals = pgTable(
  'deals',
  {
    id: serial('id').primaryKey(),
    source: text('source').notNull(),
    sourceId: text('source_id').notNull(),
    dedupeKey: text('dedupe_key').notNull(),
    title: text('title').notNull(),
    dealUrl: text('deal_url').notNull(),
    productUrl: text('product_url'),
    imageUrl: text('image_url'),
    sourceCategory: text('source_category'),
    matchedCategory: text('matched_category'),
    merchant: text('merchant'),
    seller: text('seller'),
    price: numeric('price', { precision: 12, scale: 2, mode: 'number' }),
    marketPrice: numeric('market_price', { precision: 12, scale: 2, mode: 'number' }),
    marketSource: text('market_source'),
    discountPct: numeric('discount_pct', { precision: 5, scale: 1, mode: 'number' }),
    currency: text('currency').notNull().default('EUR'),
    condition: text('condition'),
    availability: text('availability'),
    shipping: text('shipping'),
    shipsToGermany: text('ships_to_germany').notNull().default('unknown'),
    asin: text('asin'),
    ean: text('ean'),
    model: text('model'),
    priceHistory: jsonb('price_history').$type<PriceHistory>(),
    verificationStatus: text('verification_status').notNull().default('unverified'),
    verificationNotes: text('verification_notes'),
    purchaseStatus: text('purchase_status').notNull().default('disabled'),
    qualifies: boolean('qualifies').notNull().default(false),
    rejectReason: text('reject_reason'),
    alertedAt: timestamp('alerted_at', { withTimezone: true }),
    alertError: text('alert_error'),
    publishedAt: timestamp('published_at', { withTimezone: true }),
    firstSeenAt: timestamp('first_seen_at', { withTimezone: true }).notNull().defaultNow(),
    lastSeenAt: timestamp('last_seen_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique('deals_source_source_id_unique').on(t.source, t.sourceId)],
)

export const scans = pgTable('scans', {
  id: serial('id').primaryKey(),
  trigger: text('trigger').notNull(),
  status: text('status').notNull().default('running'),
  startedAt: timestamp('started_at', { withTimezone: true }).notNull().defaultNow(),
  finishedAt: timestamp('finished_at', { withTimezone: true }),
  itemsSeen: integer('items_seen').notNull().default(0),
  newItems: integer('new_items').notNull().default(0),
  qualifying: integer('qualifying').notNull().default(0),
  alertsSent: integer('alerts_sent').notNull().default(0),
  errors: integer('errors').notNull().default(0),
  error: text('error'),
})

export const scanEvents = pgTable('scan_events', {
  id: serial('id').primaryKey(),
  scanId: integer('scan_id').notNull(),
  source: text('source').notNull(),
  kind: text('kind').notNull(),
  message: text('message'),
  items: integer('items'),
  durationMs: integer('duration_ms'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
})

export type DealRow = typeof deals.$inferSelect
export type NewDealRow = typeof deals.$inferInsert
export type ScanRow = typeof scans.$inferSelect
