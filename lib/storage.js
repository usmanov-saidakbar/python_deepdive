const { Pool } = require('pg');
const { Redis } = require('@upstash/redis');

function createStorage(env = process.env) {
  if (env.DATABASE_URL) {
    const pool = new Pool({ connectionString: env.DATABASE_URL, max: 10, connectionTimeoutMillis: 5000 });
    pool.on('error', (error) => console.error('Database connection error:', error.message));
    const ready = pool.query(`CREATE SCHEMA IF NOT EXISTS tracker;
      CREATE TABLE IF NOT EXISTS tracker.progress (
        key text PRIMARY KEY, value jsonb NOT NULL DEFAULT '{}', updated_at timestamptz NOT NULL DEFAULT now()
      )`);
    return {
      kind: 'postgres',
      async get(key) { await ready; return (await pool.query('SELECT value FROM tracker.progress WHERE key = $1', [key])).rows[0]?.value || null; },
      async set(key, value) {
        await ready;
        await pool.query(`INSERT INTO tracker.progress(key,value) VALUES($1,$2::jsonb)
          ON CONFLICT(key) DO UPDATE SET value=EXCLUDED.value, updated_at=now()`, [key, JSON.stringify(value)]);
      },
      async ping() { await ready; await pool.query('SELECT 1'); },
      close: () => pool.end(),
    };
  }
  if (env.UPSTASH_REDIS_REST_URL && env.UPSTASH_REDIS_REST_TOKEN) {
    const redis = new Redis({ url: env.UPSTASH_REDIS_REST_URL, token: env.UPSTASH_REDIS_REST_TOKEN });
    return { kind: 'upstash', get: key => redis.get(key), set: (key, value) => redis.set(key, value), ping: () => redis.ping(), close: async () => {} };
  }
  return null;
}
module.exports = { createStorage };
