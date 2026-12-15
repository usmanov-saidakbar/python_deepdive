// PostgreSQL in the browser (PGlite: the real PostgreSQL server compiled to WebAssembly).
// Runs in a module worker so a long query never freezes the page; "Stop" terminates it.
import { PGlite } from 'https://cdn.jsdelivr.net/npm/@electric-sql/pglite@0.6.2/dist/index.js';

// Return every value as PostgreSQL's own text output, as psql shows it:
// exact numerics, timestamps in the session time zone, t/f, {array} literals.
const AS_TEXT = {};
for (const oid of [16, 17, 18, 19, 20, 21, 23, 24, 25, 26, 114, 142, 700, 701, 790, 1000, 1005, 1007, 1009, 1015, 1016, 1021,
  1022, 1028, 1043, 1082, 1083, 1114, 1115, 1182, 1184, 1185, 1186, 1187, 1231, 1266, 1700, 2950, 2951, 3802, 3807]) AS_TEXT[oid] = v => v;
const MAX_ROWS = 1000;
const NORTHBANK = ['customers', 'accounts', 'merchants', 'fx_rates', 'balance_snapshots', 'aml_alerts', 'transactions'];

let db = null;
const loaded = new Set();
const status = text => postMessage({ status: text });

async function blobOf(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Could not download ${url} (HTTP ${response.status}).`);
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes[0] !== 0x1f || bytes[1] !== 0x8b) return new Blob([bytes]); // already decoded by the server
  return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).blob();
}
async function textOf(url) { return (await blobOf(url)).text(); }

const DATASETS = {
  // The four supplied SQL exercises (interview_sql) and the banking BI CSVs (interview_bi):
  // the same seed script the Docker stack runs, with its COPY files read over HTTP.
  async telegram(pg) {
    const seed = await textOf('/datasets/telegram/seed.sql');
    for (const part of seed.split(/^(COPY \w+ FROM '[^']+' WITH \(FORMAT csv, HEADER true\);)\s*$/m)) {
      const copy = part.match(/^COPY (\w+) FROM '\/seed\/telegram\/([\w.-]+)'/);
      if (copy) {
        status(`Loading interview_bi.${copy[1]}…`);
        await pg.query(`COPY ${copy[1]} FROM '/dev/blob' WITH (FORMAT csv, HEADER true)`, [], { blob: await blobOf('/interview-assets/telegram/' + copy[2]) });
      } else if (part.trim()) await pg.exec(part);
    }
  },
  // NorthBank Stage 1: a verbatim sample of the public dataset (see public/datasets/northbank-sample/manifest.json).
  // nb is read-only for the role "intern", as it is for the grader.
  async northbank(pg) {
    await pg.exec(await textOf('/datasets/northbank-sample/schema.sql'));
    for (const table of NORTHBANK) {
      status(`Loading nb.${table}…`);
      await pg.query(`COPY nb.${table} FROM '/dev/blob' WITH (FORMAT csv, HEADER true)`, [], { blob: await blobOf(`/datasets/northbank-sample/${table}.csv.gz`) });
    }
    status('Analyzing tables…');
    await pg.exec(`ANALYZE;
      CREATE SCHEMA IF NOT EXISTS work;
      DO $$ BEGIN IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'intern') THEN CREATE ROLE intern NOLOGIN; END IF; END $$;
      GRANT USAGE ON SCHEMA nb TO intern;
      GRANT SELECT ON ALL TABLES IN SCHEMA nb TO intern;
      GRANT USAGE, CREATE ON SCHEMA work TO intern;`);
  },
  async scratch(pg) { await pg.exec('CREATE SCHEMA IF NOT EXISTS work;'); },
};

async function database() {
  if (!db) {
    status('Starting PostgreSQL in your browser (first time: about 16 MB)…');
    db = await PGlite.create();
  }
  return db;
}

// Split a script into statements the way psql does: semicolons outside strings,
// quoted identifiers, dollar-quoted bodies and comments end a statement.
function splitStatements(sql) {
  const statements = [];
  let start = 0, i = 0;
  const push = end => { const text = sql.slice(start, end); if (text.replace(/--[^\n]*|\/\*[\s\S]*?\*\//g, '').trim()) statements.push({ text, offset: start }); };
  while (i < sql.length) {
    const c = sql[i], next = sql[i + 1];
    if (c === '-' && next === '-') { while (i < sql.length && sql[i] !== '\n') i++; continue; }
    if (c === '/' && next === '*') {
      let depth = 1; i += 2;
      while (i < sql.length && depth) { if (sql[i] === '/' && sql[i + 1] === '*') { depth++; i += 2; } else if (sql[i] === '*' && sql[i + 1] === '/') { depth--; i += 2; } else i++; }
      continue;
    }
    if (c === "'" || c === '"') {
      const escapes = c === "'" && /[eE]/.test(sql[i - 1] || '') && !/\w/.test(sql[i - 2] || '');
      i++;
      while (i < sql.length) {
        if (escapes && sql[i] === '\\') { i += 2; continue; }
        if (sql[i] === c) { if (sql[i + 1] === c) { i += 2; continue; } break; }
        i++;
      }
      i++; continue;
    }
    if (c === '$') {
      const tag = sql.slice(i).match(/^\$([A-Za-z_][A-Za-z0-9_]*)?\$/);
      if (tag && !/[\w$]/.test(sql[i - 1] || '')) {
        const close = sql.indexOf(tag[0], i + tag[0].length);
        i = close < 0 ? sql.length : close + tag[0].length; continue;
      }
    }
    if (c === ';') { push(i + 1); start = i + 1; }
    i++;
  }
  push(sql.length);
  return statements;
}

function failure(error, statement) {
  const position = Number(error.position);
  return { message: error.message || String(error), code: error.code, detail: error.detail, hint: error.hint,
    position: statement && position ? statement.offset + position : undefined };
}

async function runScript(pg, sql) {
  const results = [];
  for (const statement of splitStatements(sql)) {
    const started = performance.now();
    let output;
    try {
      output = (await pg.exec(statement.text, { rowMode: 'array', parsers: AS_TEXT })).filter(r => r.fields.length || r.command || r.affectedRows).pop() || { fields: [], rows: [] };
    } catch (error) {
      return { results, error: failure(error, statement), offset: statement.offset };
    }
    const summary = statement.text.replace(/--[^\n]*|\/\*[\s\S]*?\*\//g, ' ').replace(/\s+/g, ' ').trim();
    results.push({ offset: statement.offset, summary: summary.length > 80 ? summary.slice(0, 79) + '…' : summary, ms: Math.round(performance.now() - started), fields: output.fields.map(f => f.name), types: output.fields.map(f => f.dataTypeID),
      rows: output.rows.slice(0, MAX_ROWS), rowCount: output.rows.length, affectedRows: output.affectedRows || 0 });
  }
  return { results };
}

async function open({ datasets = [], setup = '' }) {
  const pg = await database();
  for (const name of datasets) {
    if (loaded.has(name)) continue;
    if (!DATASETS[name]) throw new Error('Unknown dataset ' + name);
    await DATASETS[name](pg);
    loaded.add(name);
  }
  if (setup) await pg.exec(setup);
  status('');
  return { version: (await pg.query('select version()')).rows[0].version };
}

async function schema({ schemas }) {
  const pg = await database();
  const result = await pg.query(`SELECT table_schema, table_name, string_agg(column_name || ' ' || data_type, ', ' ORDER BY ordinal_position) AS columns
    FROM information_schema.columns WHERE table_schema = ANY($1) GROUP BY 1, 2 ORDER BY 1, 2`, [schemas]);
  return result.rows;
}

const OPS = {
  open,
  schema,
  async query({ sql }) { return runScript(await database(), sql); },
  async files({ files }) {
    const pg = await database();
    const report = [];
    for (const file of files) {
      const started = performance.now();
      const run = await runScript(pg, file.sql);
      const last = [...run.results].reverse().find(r => r.fields.length);
      report.push({ name: file.name, ms: Math.round(performance.now() - started), error: run.error, last });
      postMessage({ status: `${file.name}: ${run.error ? 'error' : 'done'}` });
    }
    status('');
    return report;
  },
};

self.onmessage = async ({ data }) => {
  const { id, op } = data;
  try {
    postMessage({ id, result: await OPS[op](data) });
  } catch (error) {
    status('');
    postMessage({ id, error: { message: error.message || String(error), code: error.code } });
  }
};
