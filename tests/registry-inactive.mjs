import assert from 'node:assert/strict';
import {readdirSync,readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {timingSafeEqual} from 'node:crypto';
import worker from '../server/archive/worker.mjs';

const sql=new DatabaseSync(':memory:');
const migrations=new URL('../server/archive/drizzle/',import.meta.url);
for(const f of readdirSync(migrations).filter(f=>f.endsWith('.sql')).sort()){
  sql.exec(readFileSync(new URL(f,migrations),'utf8'));
}
function stmt(query,values=[]){
  function all(){return sql.prepare(query).all(...values);}
  return {
    bind:(...args)=>stmt(query,args),
    first:async()=>sql.prepare(query).get(...values)||null,
    all:async()=>({results:all()}),
    run:async()=>({meta:{changes:sql.prepare(query).run(...values).changes}}),
    batch:()=>({results:all(),meta:{changes:sql.prepare('SELECT changes() AS n').get().n}})
  };
}
const password=crypto.randomUUID();
const env={DGP_OPERATOR_PASSWORD:password,DGP_OPERATOR_2_PASSWORD:password,DGP_ADMIN_PASSWORD:password,DGP_OBSERVER_PASSWORD:password,
  DGP_EXAMPLE_SERVICE_NUMBERS:JSON.stringify({'archive-ht-07':'PORTAL-SEED-07'}),
  BUCKET:{head:async()=>null,get:async()=>null},DB:{prepare:stmt,batch:async(stmts)=>{
    sql.exec('BEGIN');try{const rows=stmts.map(s=>s.batch());sql.exec('COMMIT');return rows;}
    catch(e){sql.exec('ROLLBACK');throw e;}
  }}};
crypto.subtle.timingSafeEqual||=((a,b)=>timingSafeEqual(new Uint8Array(a),new Uint8Array(b)));
async function call(path,method,token,data){
  return worker.fetch(new Request('https://fixture.test/api/'+path,{method,
    headers:{...(token?{Authorization:'Bearer '+token}:{}),...(data?{'Content-Type':'application/json'}:{})},
    body:data?JSON.stringify(data):undefined}),env);
}
async function login(login){
  const res=await call('staff/login','POST',null,{login,password});assert.equal(res.status,200);
  return (await res.json()).token;
}
const op=await login('operator'),stateOp=await login('operator-2'),viewer=await login('observer');
const shown='RSO-042',stamp=new Date(Math.floor(Date.now()/1000)*1000);
function card(num,service,source='manual'){
  const id=crypto.randomUUID(),data={base:0,sequence:1,proof:crypto.randomUUID().replaceAll('-','').repeat(2),writer:crypto.randomUUID(),
    snapshot:{registered:'20.12.2026',received:stamp.getTime()/1000,number:String(num),cads:[],stageLog:[],employee:'',object:'Учебный объект',incoming:service,
      ...(source==='manual'?{}:{exampleId:source})},
    check:{schema:'dgp-check/v1',source,resource:'Теплоснабжение',localNumber:num,registeredAt:stamp.toISOString(),phase:0,
      evidence:[],caseNumber:null,documentNumber:null,documentDate:null,completedAt:null,workflow:null,document:null,outcome:null,border:null,catalog:null}};
  return {id,data};
}
const save=(c,token=op)=>call('registry/'+c.id,'PUT',token,c.data);
const deactivate=(c,version,token=stateOp)=>call('registry/'+c.id+'/inactive','POST',token,{version});
const canUse=(n)=>call('registry/service-number','POST',op,{serviceNumber:n});
const report=async res=>{const msg=await res.text();assert.equal(res.status,200,msg);return JSON.parse(msg);};
// A release-8 manual card has an incoming reference but no serviceNumber or reservation row.
const old=card(234,shown);
await report(await save(old));
sql.prepare('DELETE FROM dgp_registry_service_numbers WHERE record_id=?').run(old.id);
assert.equal((await canUse(shown)).status,409);
const manual=card(235,shown),xml=card(236,'Другой входящий номер');
manual.data.snapshot.serviceNumber=shown;xml.data.snapshot.serviceNumber=shown;
assert.equal((await save(manual)).status,409);
assert.equal((await save(xml)).status,409);
assert.equal((await deactivate(old,1,viewer)).status,403);
assert.equal((await deactivate(old,1,op)).status,403);
sql.prepare("UPDATE dgp_staff_roles SET manage_state=1 WHERE role_login='operator-2'").run();
assert.equal((await deactivate(old,9)).status,409);
const receipt=await report(await deactivate(old,1));
assert.equal(receipt.inactive,true);assert.equal(receipt.version,2);
assert.deepEqual(await report(await deactivate(old,1)),receipt);
const registry=await report(await call('registry','GET',viewer));
const inactive=registry.items.find(i=>i.id===old.id);
assert.equal(inactive.inactive,true);assert.equal(inactive.inactiveAt,receipt.inactiveAt);
assert.equal(inactive.snapshot.object,old.data.snapshot.object);
await report(await canUse(shown));
const writes=await Promise.all([save(manual),save(xml,stateOp)]);
assert.deepEqual(writes.map(r=>r.status).sort(),[200,409]);
assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM dgp_checks').get().n,2);
await report(await deactivate(old,1)); // repeat after another card already owns the number
assert.equal((await canUse(shown)).status,409);
assert.equal((await save(old)).status,409);
// A package template, stale lock for a removed example and stale UUID must never
// occupy a number. Initialise from a deployed pre-fix registry (including marker 1).
sql.exec("DELETE FROM dgp_registry_initializations WHERE version=4");
sql.prepare('INSERT INTO dgp_registry_service_numbers VALUES(?,?)').run('PORTAL-SEED-07','seed/archive-ht-07');
sql.prepare('INSERT INTO dgp_registry_service_numbers VALUES(?,?)').run('ORPHAN-MANUAL',crypto.randomUUID());
await report(await canUse('PORTAL-SEED-07'));
assert.equal(sql.prepare("SELECT count(*) AS n FROM dgp_registry_service_numbers WHERE service_number IN ('PORTAL-SEED-07','ORPHAN-MANUAL')").get().n,0);
assert.equal((await canUse(shown)).status,409);
const seed=card(107,'','archive-ht-07');
await report(await save(seed));
assert.equal(sql.prepare("SELECT service_number FROM dgp_registry_service_numbers WHERE record_id='seed/archive-ht-07'").get().service_number,'PORTAL-SEED-07');
assert.equal((await canUse('PORTAL-SEED-07')).status,409);
// Even a live card created before the claim index existed still owns its original number.
sql.prepare("DELETE FROM dgp_registry_service_numbers WHERE record_id='seed/archive-ht-07'").run();
assert.equal((await canUse('PORTAL-SEED-07')).status,409);
await report(await deactivate(seed,1));
await report(await canUse('PORTAL-SEED-07'));
const reuse=card(237,'PORTAL-SEED-07');reuse.data.snapshot.serviceNumber='PORTAL-SEED-07';
// A stale inactive claim appearing after the one-time cleanup cannot win against an active save.
sql.prepare('INSERT INTO dgp_registry_service_numbers VALUES(?,?)').run('PORTAL-SEED-07','seed/archive-ht-07');
await report(await save(reuse));
assert.equal((await canUse('PORTAL-SEED-07')).status,409);
console.log('PASS manual and XML duplicates; historical fallback; state permission, transfer and retry; two concurrent role sessions; existing inactive seed portal number reusable once.');

// A completed pre-rename record may receive additional materials under its current
// employee names. A different employee must never be accepted as its historical author.
const closed=card(238,'CLOSED-ALIAS-CHECK');
const oldOperator='Моисеев Дмитрий Павлович',oldAuthor='Гордеев Сергей Игоревич';
Object.assign(closed.data.snapshot,{employee:oldOperator,docAuthor:oldAuthor,end:stamp.getTime()/1000});
Object.assign(closed.data.check,{phase:4,completedAt:stamp.toISOString()});
await report(await save(closed));
const archive=await report(await call('checks/'+closed.id,'GET',viewer));
assert.equal(archive.result.employee,'Иванов Иван Иванович');
assert.equal(archive.result.docAuthor,'Петров Петр Петрович');
const directory=await report(await call('registry','GET',viewer));
const readOnlySnapshot=directory.items.find(v=>v.id===closed.id).snapshot;
assert.equal(readOnlySnapshot.employee,archive.result.employee);
assert.equal(readOnlySnapshot.docAuthor,archive.result.docAuthor);
assert.equal(JSON.parse(sql.prepare('SELECT work_snapshot FROM dgp_checks WHERE id=?').get(closed.id).work_snapshot).docAuthor,oldAuthor);
env.BUCKET.head=async()=>({size:1});
Object.assign(closed.data,{base:1,sequence:2,snapshot:{...readOnlySnapshot,serviceNumber:'CLOSED-ALIAS-CHECK',packageId:'a'.repeat(64)}});
closed.data.snapshot.docAuthor='Сидоров Сидр Тестович';
assert.equal((await save(closed)).status,409);
closed.data.snapshot.docAuthor=archive.result.docAuthor;
await report(await save(closed));
assert.equal(sql.prepare('SELECT work_owner FROM dgp_checks WHERE id=?').get(closed.id).work_owner,oldOperator.toLowerCase());
console.log('PASS old assignments and authors projected under current names; adding documents preserves authorship and rejects substitution.');

// Publishing template metadata for an absent card must not reserve its number in D1.
const admin=await login('dit-admin');
let linked=[];
env.BUCKET={head:async()=>({size:1}),get:async()=>({json:async()=>({items:linked}),etag:'fixture'}),
 put:async(_key,body)=>{linked=JSON.parse(body).items;return {};}};
const {expected}=await report(await call('application-packages/examples','GET',admin));
const sample=expected.find(x=>x.exampleId==='archive-el-05');
await report(await call('application-packages/examples','PUT',admin,{items:[{...sample,serviceNumber:'FROM-R2'}]}));
await report(await canUse('from-r2'));
assert.equal(sql.prepare("SELECT count(*) AS n FROM dgp_registry_service_numbers WHERE service_number='FROM-R2'").get().n,0);
const emptySeed=card(105,'','archive-el-05'),explicit=card(299,'FROM-R2');
const parallel=await Promise.all([save(emptySeed),save(explicit,stateOp)]);
assert.deepEqual(parallel.map(r=>r.status).sort(),[200,409]);
assert.equal((await canUse('FROM-R2')).status,409);
console.log('PASS unlinked R2/env templates, orphan cleanup, legacy active seeds and concurrent claim acquisition.');

// A lock with a real UUID but a superseded manual number is no longer a duplicate.
const historical=card(301,'CURRENT-301');
await report(await save(historical));
sql.prepare('UPDATE dgp_registry_service_numbers SET service_number=? WHERE record_id=?').run('FORMER-301',historical.id);
await report(await canUse('FORMER-301'));
assert.equal((await canUse('CURRENT-301')).status,409);
await report(await save(card(302,'FORMER-301')));
