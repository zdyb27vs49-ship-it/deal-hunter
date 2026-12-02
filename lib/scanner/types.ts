export type MarketSource =
  | 'keepa_90d_avg'
  | 'community_next_best_price'
  | 'price_comparison_in_post'
  | 'claimed_original_price'
  | 'listing_original_price'

export type RawDeal = {
  source: string
  sourceId: string
  title: string
  dealUrl: string
  productUrl?: string
  imageUrl?: string
  sourceCategories: string[]
  merchant?: string
  seller?: string
  price?: number
  marketPrice?: number
  marketSource?: MarketSource
  text: string
  asin?: string
  ean?: string
  /** true = confirmed live, false = confirmed expired, undefined = not checked */
  isLive?: boolean
  availability?: string
  shipping?: string
  shipsToGermany: 'yes' | 'no' | 'unknown'
  condition?: string
  publishedAt?: Date
  isTrending?: boolean
  detailChecked?: boolean
  notes: string[]
}

export type ScanContext = {
  deadline: number
  logError: (source: string, kind: string, message: string) => void
}

export type DealSource = {
  id: string
  /** Returns a reason when the source can't run (e.g. missing credentials). */
  missingConfig?: () => string | undefined
  fetchDeals: (ctx: ScanContext) => Promise<RawDeal[]>
  /** Optional per-deal verification step for new items (e.g. fetch the deal page). */
  enrich?: (deal: RawDeal, ctx: ScanContext) => Promise<RawDeal>
  shouldEnrich?: (deal: RawDeal) => boolean
  maxEnrich?: number
}
