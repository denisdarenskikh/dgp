import fs from 'node:fs';
import pg from 'pg';

const { Pool } = pg;

function translate(sql, ignoreInsert) {
  let index = 0;
  let text = sql.replace(/\?/g, () => `$${++index}`);
  text = text.replace(/INSERT OR IGNORE INTO/gi, 'INSERT INTO');
  text = text.replace(/json_group_array\(([^)]+)\)/gi, "COALESCE(json_agg($1)::text, '[]')");
  text = text.replace(/json_extract\(([^,]+),\s*'\$\.([^']+)'\)/gi, "(($1)::json->>'$2')");
  text = text.replace(/length\(CAST\(([^)]+) AS BLOB\)\)/gi, 'octet_length($1::text)');
  text = text.replace(/\s+COLLATE NOCASE/gi, '');
  text = text.replace(/\bMIN\(([^,()]+),([^)]+)\)/gi, 'LEAST($1,$2)');
  text = text.replace(/\bMAX\(([^,()]+),([^)]+)\)/gi, 'GREATEST($1,$2)');
  text = text.replace(/\bmax\((\d+),/g, 'GREATEST($1,');
  text = text.replace(/\sIS\s+(\$\d+)/gi, ' IS NOT DISTINCT FROM $1');
  text = text.replace(/\sIS\s+\(/gi, ' IS NOT DISTINCT FROM (');
  text = text.replace(/\bjson_quote\(([^)]+)\)/gi, 'to_json($1)::text');
  text = text.replace(/\bAS\s+([A-Za-z_][A-Za-z0-9_]*[A-Z][A-Za-z0-9_]*)\b/g, 'AS "$1"');
  if (ignoreInsert && !/ON CONFLICT/i.test(text)) text += ' ON CONFLICT DO NOTHING';
  return text;
}

function wrapError(error) {
  if (error?.code === '23505') {
    error.message = `UNIQUE constraint failed: ${error.constraint || ''} ${error.detail || error.message}`;
  }
  return error;
}

class Statement {
  constructor(db, sql) {
    this.db = db;
    this.sql = sql;
    this.args = [];
    this.ignoreInsert = /INSERT OR IGNORE INTO/i.test(sql);
  }
  bind(...args) {
    this.args = args;
    return this;
  }
  async first() {
    const result = await this.db.query(this);
    return result.rows[0] ?? null;
  }
  async all() {
    const result = await this.db.query(this);
    return { results: result.rows };
  }
  async run() {
    const result = await this.db.query(this);
    return { meta: { changes: result.rowCount ?? 0 }, results: result.rows };
  }
}

export class Database {
  constructor(pool) {
    this.pool = pool;
    this.client = null;
    this.lastChanges = 0;
  }
  withSession() {
    return this;
  }
  prepare(sql) {
    return new Statement(this, sql);
  }
  async query(statement) {
    let sql = statement.sql;
    if (/WHERE changes\(\)=1/i.test(sql)) {
      if (!this.lastChanges) return { rows: [], rowCount: 0 };
      sql = sql.replace(/WHERE changes\(\)=1/i, 'WHERE TRUE');
    }
    const text = translate(sql, statement.ignoreInsert);
    const runner = this.client ?? this.pool;
    try {
      const result = await runner.query(text, statement.args);
      this.lastChanges = result.rowCount ?? 0;
      return result;
    } catch (error) {
      throw wrapError(error);
    }
  }
  async batch(statements) {
    const client = await this.pool.connect();
    const previous = this.client;
    this.client = client;
    try {
      await client.query('BEGIN');
      const out = [];
      for (const statement of statements) out.push(await statement.run());
      await client.query('COMMIT');
      return out;
    } catch (error) {
      try { await client.query('ROLLBACK'); } catch {}
      throw wrapError(error);
    } finally {
      this.client = previous;
      client.release();
    }
  }
}

export async function openDatabase(connectionString, schemaPath) {
  const pool = new Pool({ connectionString });
  const sql = fs.readFileSync(schemaPath, 'utf8');
  await pool.query(sql);
  return new Database(pool);
}
