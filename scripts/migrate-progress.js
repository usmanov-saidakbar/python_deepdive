require('dotenv').config();
const { Redis } = require('@upstash/redis');
const { Pool } = require('pg');
const { createStorage } = require('../lib/storage');

async function main() {
  const email = String(process.argv[2] || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Usage: npm run migrate-progress -- you@example.com');
  if (!process.env.DATABASE_URL) throw new Error('Set DATABASE_URL to the destination PostgreSQL database.');
  if (!process.env.UPSTASH_REDIS_REST_URL || !process.env.UPSTASH_REDIS_REST_TOKEN) throw new Error('Configure the source Upstash credentials in your private .env.');
  const source = new Redis({url:process.env.UPSTASH_REDIS_REST_URL,token:process.env.UPSTASH_REDIS_REST_TOKEN});
  const storage = createStorage();
  const pool = new Pool({connectionString:process.env.DATABASE_URL});
  try {
    await storage.ping();
    for (const prefix of ['progress','databricks','roadmap','russian','leetcode','interview','anki','competence']) {
      const key = `${prefix}:${email}`;
      const value = await source.get(key);
      if (value === null) { console.log(`${prefix}: no source data`); continue; }
      const result = await pool.query(`INSERT INTO tracker.progress(key,value) VALUES($1,$2::jsonb) ON CONFLICT(key) DO NOTHING`,[key,JSON.stringify(value)]);
      console.log(`${prefix}: ${result.rowCount ? 'copied' : 'destination already exists; skipped'}`);
    }
  } finally { await pool.end(); await storage.close(); }
}
main().catch(error => { console.error(error.message); process.exitCode=1; });
