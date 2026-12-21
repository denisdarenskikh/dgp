import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { timingSafeEqual } from 'node:crypto';
import worker from '../server/archive/worker.mjs';

const sql = new DatabaseSync(':memory:');
const migrations = new URL('../server/archive/drizzle/', import.meta.url);
for (const file of readdirSync(migrations).filter(file => file.endsWith('.sql')).sort()) {
  sql.exec(readFileSync(new URL(file, migrations), 'utf8'));
}
function statement(query, args = []) {
  const stmt = sql.prepare(query);
  return {
    bind: (...v) => statement(query, v),
    first: () => stmt.get(...args) || null,
    all: () => ({ results: stmt.all(...args) }),
    run: () => ({ meta: { changes: stmt.run(...args).changes } }),
    execute: () => ({ results: stmt.all(...args), meta: { changes: sql.prepare('SELECT changes() AS n').get().n } })
  };
}
const DB = {prepare: statement, batch(statements) {
  sql.exec('BEGIN');
  try {const result = statements.map(stmt => stmt.execute()); sql.exec('COMMIT'); return result;}
  catch (err) {sql.exec('ROLLBACK'); throw err;}
}};
crypto.subtle.timingSafeEqual ||= (a,b) => timingSafeEqual(new Uint8Array(a),new Uint8Array(b));
const env = { DB, BUCKET:{get:async()=>null}, DGP_OPERATOR_PASSWORD:crypto.randomUUID(), DGP_OPERATOR_2_PASSWORD:crypto.randomUUID(), DGP_ADMIN_PASSWORD:crypto.randomUUID() };
async function request(method, path, token, data) {
  return worker.fetch(new Request('https://accounts.test/api/'+path, {
    method, headers:{...(token ? {Authorization:'Bearer '+token} : {}),...(data ? {'Content-Type':'application/json'} : {})},
    body:data ? JSON.stringify(data) : undefined
  }), env);
}
async function login(login,password) {
  const res=await request('POST','staff/login',null,{login,password});assert.equal(res.status,200);
  return res.json();
}
const special='Оператор с доступом к состоянию заявки';
const [op,op2,admin]=await Promise.all([
  login('operator',env.DGP_OPERATOR_PASSWORD), login('operator-2',env.DGP_OPERATOR_2_PASSWORD), login('dit-admin',env.DGP_ADMIN_PASSWORD)
]);
assert.equal(op.role,'Оператор'); assert.equal(op2.role,special);
assert.notEqual(op2.name,op.name); assert.notEqual(op2.token,op.token);
assert.equal((await request('POST','staff/login',null,{login:'operator-2',password:env.DGP_OPERATOR_PASSWORD})).status,401);
for(const who of [op,op2]) {
  const identity=await (await request('GET','staff/session',who.token)).json();
  assert.deepEqual(identity,{name:who.name,role:who.role,login:who.login});
  assert.equal((await request('GET','registry',who.token)).status,200);
}
const rows=(await (await request('GET','staff',admin.token)).json()).staff;
const profile=rows.find(v=>v.roleLogin==='operator-2'); assert.equal(profile.role,special);
const roleChange={name:profile.name,role:'Оператор',expected:profile.version};
assert.equal((await request('PUT','staff',op2.token,roleChange)).status,403);
assert.equal((await request('PUT','staff',admin.token,roleChange)).status,200);
assert.equal((await (await request('GET','staff/session',op2.token)).json()).role,'Оператор');
assert.equal((await request('PUT','staff',admin.token,{...roleChange,expected:profile.version+1,role:special})).status,200);
assert.equal((await (await request('GET','staff/session',op2.token)).json()).role,special);
assert.equal((await request('POST','staff/logout',op.token,{})).status,200);
assert.equal((await request('GET','staff/session',op.token)).status,401);
assert.equal((await request('GET','staff/session',op2.token)).status,200);
console.log('PASS independent operator sessions and credentials, separate identities, live role assignment/demotion and independent logout.');
