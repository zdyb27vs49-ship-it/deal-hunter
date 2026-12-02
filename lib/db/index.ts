import 'server-only'

import { drizzle } from 'drizzle-orm/node-postgres'
import { Pool } from 'pg'

import * as schema from './schema'

const globalForDb = globalThis as unknown as { dealPool?: Pool }

export const pool = globalForDb.dealPool ?? new Pool({ connectionString: process.env.DATABASE_URL, max: 5 })
if (process.env.NODE_ENV !== 'production') globalForDb.dealPool = pool

export const db = drizzle(pool, { schema })
