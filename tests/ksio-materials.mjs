import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {createRequire} from 'node:module';
import {createContext,runInContext} from 'node:vm';
import {DatabaseSync} from 'node:sqlite';
import {timingSafeEqual} from 'node:crypto';
import worker from '../server/archive/worker.mjs';

const Zip=createRequire(import.meta.url)('../assets/vendor/jszip-3.10.1.min.js');
const page=readFileSync(new URL('../index.html',import.meta.url),'utf8');
function source(start,end){
  const a=page.indexOf(start),b=page.indexOf(end,a+start.length);
  assert.ok(a>=0&&b>a,'Missing client code: '+start);return page.slice(a,b);
}
function getFn(name){
  const a=page.search(new RegExp('^(?:async )?function '+name+'\\(', 'm'));
  assert.ok(a>=0,'Missing client function '+name);
  const newline=page.indexOf('\n',a);
  return page.slice(a,page.slice(a,newline).endsWith('}')?newline:page.indexOf('\n}',newline)+2);
}
const sql=new DatabaseSync(':memory:');
const migrations=new URL('../server/archive/drizzle/',import.meta.url);
for(const f of readdirSync(migrations).filter(f=>f.endsWith('.sql')).sort())sql.exec(readFileSync(new URL(f,migrations),'utf8'));
const stmt=(s,args=[])=>({
  bind:(...args)=>stmt(s,args),
  first:async()=>sql.prepare(s).get(...args)||null,
  run:async()=>({meta:{changes:sql.prepare(s).run(...args).changes}}),
  all:async()=>({results:sql.prepare(s).all(...args)}),
  execute:()=>({results:sql.prepare(s).all(...args),meta:{changes:sql.prepare('select changes() n').get().n}})
});
const objects=new Map();
const DB={prepare:stmt,batch:async stmts=>{
  sql.exec('BEGIN');try{const results=stmts.map(stmt=>stmt.execute());sql.exec('COMMIT');return results}
  catch(e){sql.exec('ROLLBACK');throw e}
}};
const BUCKET={
  async head(key){const obj=objects.get(key);return obj?{size:obj.body.size,customMetadata:obj.meta}:null},
  async get(key){const obj=objects.get(key);return obj?{size:obj.body.size,customMetadata:obj.meta,body:obj.body.stream(),json:async()=>JSON.parse(await obj.body.text())}:null},
  async put(key,value,options){objects.set(key,{body:new Blob([value]),meta:options?.customMetadata})}
};
crypto.subtle.timingSafeEqual||=((a,b)=>timingSafeEqual(new Uint8Array(a),new Uint8Array(b)));
const password=crypto.randomUUID(),env={DB,BUCKET,DGP_ADMIN_PASSWORD:password,DGP_OBSERVER_PASSWORD:password};
async function request(path,token,options={}){
  return worker.fetch(new Request('https://fixture.invalid/api/'+path,{...options,headers:{
    ...(typeof options.body==='string'?{'Content-Type':'application/json'}:{}),...options.headers,...(token?{Authorization:'Bearer '+token}:{})}}),env);
}
async function account(login){
  const resp=await request('staff/login','',{method:'POST',body:JSON.stringify({login,password})});
  assert.equal(resp.status,200);return (await resp.json()).token;
}
const admin=await account('dit-admin'),viewer=await account('observer');
const scheme='ВЖ128БВ',MiB=1048576,limit=300*MiB;
const materials=(path,options={},token=admin)=>request('materials/'+path,token,options);
async function checked(response){assert.ok(response.ok,response.status+' '+(!response.ok?await response.text():''));return response}
const set=async(name=scheme)=> (await checked(await materials('sets?scheme='+encodeURIComponent(name),{},viewer))).json();
const write=(details,token=admin)=>materials('sets',{method:'PUT',body:JSON.stringify({scheme,...details})},token);
const ctx=createContext({
  window:{JSZip:Zip},Blob,Uint8Array,TextEncoder,ArrayBuffer,DataView,crypto,
  schemeZipLibrary:async()=>Zip,schemeRequest:async(path,options)=>checked(await materials(path,options)),
  schemeStaticSet:()=>null,onlineCheck:assert.ok,
});
runInContext([getFn('schemeFolder'),getFn('intakeHash'),getFn('intakeStoreLargeZip'),
  'const intakeChunkSize=8*1024*1024;',source('function schemeSafePath(','function schemeDrawPicker('),
  getFn('schemeDownloadDocs'),getFn('schemeUploadDocument'),getFn('schemeFiles'),getFn('schemeSaveComposition')].join('\n'),ctx);
function raw(name,bytes){return new File([bytes],name)}
async function upload(file){return ctx.schemeUploadDocument(file,{},()=>{})}
async function uploadSmall(name,content){
  const [file]=await ctx.schemeFileChoices([raw(name,content)]);
  return upload(file);
}
const rows=[];
for(let i=1;i<=7;i++)rows.push(await uploadSmall('Исходный-'+i+'.txt','Документ '+i));
await checked(await write({baseRevision:0,files:rows,publicReview:true})); // pre-editor request format
const original=await set();
assert.equal(original.files.length,7);
assert.equal(original.revision,1);
const added=[await uploadSmall('Новый-1.txt','Приложение 1'),await uploadSmall('Новый-2.txt','Приложение 2')];
async function verifyZip(expected){
  const actual=await set();
  assert.deepEqual(actual.files.map(f=>f.path),expected.map(f=>f.path));
  const result=await ctx.schemeDownloadDocs(scheme,()=>{},actual);
  const zipped=await Zip.loadAsync(await result.blob.arrayBuffer());
  const paths=Object.values(zipped.files).filter(f=>!f.dir).map(f=>f.name);
  assert.deepEqual(paths,expected.map(f=>scheme+'/'+f.path));
  for(const [i,f] of expected.entries()){
    const response=await checked(await materials('files/'+i+'?scheme='+encodeURIComponent(scheme)+'&revision='+actual.revision,{},viewer));
    assert.deepEqual(await zipped.file(paths[i]).async('nodebuffer'),Buffer.from(await response.arrayBuffer()));
  }
}
const addOnly={keep:original.files,files:added,publicReview:true,baseRevision:original.revision};
await checked(await write(addOnly));await verifyZip([...rows,...added]);
await checked(await write(addOnly));assert.equal((await set()).revision,2); // lost acknowledgement
const stale=await write({...addOnly,keep:original.files.slice(1)});
assert.equal(stale.status,409);
const nine=await set();
await checked(await write({keep:nine.files.slice(0,7),files:[],baseRevision:nine.revision,publicReview:false}));
const seven=await set(),mixed={keep:seven.files.slice(1),files:added,baseRevision:seven.revision,publicReview:true};
assert.equal((await write(mixed,viewer)).status,403);
assert.equal((await write({...mixed,files:[{...added[0],sha:'f'.repeat(64)}]})).status,409);
assert.deepEqual(await set(),seven); // failed commit and staged but unreferenced blobs are invisible
await checked(await write(mixed));await verifyZip([...rows.slice(1),...added]);
const eight=await set();
await checked(await write({keep:[],files:[],publicReview:false,baseRevision:eight.revision}));
assert.equal((await set()).files.length,0);
assert.ok((await set()).revision>0,'An intentionally emptied server folder suppresses fallback examples.');
console.log('PASS legacy 7 → 9 and 7 − 1 + 2 → 8, ZIP content and observer downloads, remove-only, remove-all, CAS, failed write and retry.');

// Exercise the editor's actual change/click/submit handlers. The DOM, pop-up window and
// native confirm dialog are small test doubles; reads and writes still use the real Worker.
class Element {
  constructor(tag='div'){this.tag=tag;this.children=[];this.dataset={};this.textContent='';this.isConnected=true;}
  append(...nodes){this.children.push(...nodes)}
  replaceChildren(...nodes){this.children=nodes}
  setAttribute(name,value){this[name]=value}
}
let form,save,input,panel,savedPanel,status,closedPopups=0,confirmAnswer=true,lastConfirm='',savedFolder;
const dlg={open:true,querySelectorAll:()=>[save,input].filter(x=>!x.disabled),addEventListener(){},removeEventListener(){}};
const nodes=new Map();
function modal(title,html){
  if(form)form.isConnected=false;
  dlg.open=true;nodes.clear();savedFolder=null;
  for(const [,id] of html.matchAll(/id="([^"]+)"/g))nodes.set('#'+id,new Element());
  form=nodes.get('#schemeUploadForm');form.title=title;form.html=html;
  save=new Element('button');input=new Element('input');
  form.querySelector=()=>save;form.elements={namedItem:n=>({files:input}[n])};
  panel=nodes.get('#schemeReview');savedPanel=nodes.get('#schemeSaved');status=nodes.get('#schemeUploadStatus');
  assert.doesNotMatch(form.html,/checkbox|schemeReviewHint|schemeRemaining|64 документ|Требуется просмотр/);
}
Object.assign(ctx,{
  modal,dlg,$:selector=>nodes.get(selector),esc:s=>s,button:()=>'',toast(){},archiveMutations:0,
  URL,setTimeout:()=>0,document:{createElement:tag=>new Element(tag),querySelectorAll:()=>[]},
  schemeManager:async(name,manifest)=>{savedFolder=manifest;form.isConnected=false;dlg.open=false},
});
ctx.window.DGP_ADMIN_AUTH={headers:()=>({})};
ctx.window.confirm=message=>{lastConfirm=message;return confirmAnswer};
let popup;
ctx.window.open=()=>{popup={location:{replace(){}},closed:false,close(){this.closed=true;closedPopups++}};return popup};
runInContext(getFn('schemeUpload'),ctx);
function pick(...files){
  input.files=files;input.onchange();
  return new Promise(resolve=>setImmediate(resolve));
}
const sample=name=>raw(name,'Учебный документ '+name);
const submit=()=>form.onsubmit({preventDefault(){}});
const clickReview=i=>panel.children[i].children[0].onclick();
const toggleRemove=i=>savedPanel.children[i].children.at(-1).onclick();
const name='Editor — ВЖ128БВ';
ctx.schemeUpload(name,await set(name));assert.equal(form.title,'Загрузить комплект документов');assert.equal(save.disabled,true);
await pick(sample('Первый.txt'));assert.equal(save.disabled,false);await clickReview(0);popup.close();assert.equal(closedPopups,1);
await pick(sample('Второй.txt'));assert.equal(panel.children.length,2);assert.equal(save.disabled,false);
await submit();assert.equal(savedFolder.files.length,2);
ctx.schemeUpload(name,await set(name));assert.equal(form.title,'Изменить состав комплекта');assert.ok(form.html.includes('Новые документы'));
assert.equal(save.disabled,true);await pick(sample('первый.TXT'));assert.match(status.textContent,/уже есть/);assert.equal(panel.children.length,0);
toggleRemove(0);assert.ok(savedPanel.children[0].children.some(n=>n.textContent==='Будет удалён'));assert.equal(save.disabled,false);
toggleRemove(0);assert.equal(save.disabled,true);
toggleRemove(1);confirmAnswer=false;await submit();assert.match(lastConfirm,/Второй.txt/);assert.equal(form.isConnected,true);assert.equal((await set(name)).files.length,2);
form.isConnected=false;dlg.open=false;ctx.schemeUpload(name,await set(name));assert.equal(save.disabled,true);assert.equal(savedPanel.children.length,2);
toggleRemove(1);confirmAnswer=true;await submit();assert.equal(savedFolder.files.length,1);assert.equal((await set(name)).files[0].path,'Первый.txt');
ctx.schemeUpload(name,await set(name));await pick(sample('Третий.txt'));
const failure=ctx.schemeRequest;ctx.schemeRequest=async()=>{throw Error('Соединение прервано')};
await submit();ctx.schemeRequest=failure;assert.match(status.textContent,/Соединение прервано/);assert.equal(form.isConnected,true);
assert.equal((await set(name)).files.length,1);await submit();assert.equal((await set(name)).files.length,2);
// Repeat both acceptance edits via the form, using production upload, ZIP and HTTP handlers.
const reseed=async()=>{const before=await set();await checked(await write({baseRevision:before.revision,files:rows,publicReview:true}))};
for(const deleting of [false,true]){
  await reseed();
  ctx.schemeUpload(scheme,await set());assert.equal(savedPanel.children.length,7);
  if(deleting)toggleRemove(2);
  await pick(sample('Новый-А.txt'));
  await pick(sample('Новый-Б.txt'));assert.equal(save.disabled,false);
  await submit();assert.equal(savedFolder.files.length,deleting?8:9);
  if(deleting)assert.ok(lastConfirm.includes(rows[2].path));
  await verifyZip([...(deleting?rows.filter((_,i)=>i!==2):rows),{path:'Новый-А.txt'},{path:'Новый-Б.txt'}]);
}
ctx.schemeUpload('Лимит',{revision:0,files:[]});
await pick({name:'Большой.pdf',size:200*MiB});await pick({name:'Ещё.pdf',size:110*MiB});assert.equal(panel.children.length,1);
assert.match(status.textContent,/Общий размер комплекта не должен превышать 300 МБ/);
ctx.schemeUpload('Лимит',{revision:1,files:[{path:'Старый.pdf',size:200*MiB}]});
await pick({name:'Новый.pdf',size:110*MiB});assert.equal(panel.children.length,0);assert.match(status.textContent,/300 МБ/);
toggleRemove(0);await pick({name:'Новый.pdf',size:110*MiB});assert.equal(panel.children.length,1);
toggleRemove(0);assert.match(status.textContent,/300 МБ/);
console.log('PASS editor selection accumulation, optional preview, immediate save without review, name collisions, staged deletion and confirmation cancellation, remove-only, retry and final-size validation.');

// A realistic ZIP exceeds both the former document and archive-entry counts. Multiple
// manifest pages also exceed the old one-request capacity for these long UTF-8 paths.
{
  const manyName='Пакетный импорт',zip=new Zip();
  const text='Одинаковое учебное содержимое';
  const common=await uploadSmall('Общий.txt',text);
  for(let i=0;i<800;i++)zip.file('Архив/Документация проверенного комплекта материалов '+i+'.txt',text);
  const files=await ctx.schemeFileChoices([raw('Много файлов.zip',await zip.generateAsync({type:'nodebuffer'}))]);
  assert.equal(files.length,800);
  const items=Array.from(files,f=>({...common,path:f.path}));
  assert.ok(Buffer.byteLength(JSON.stringify(items))>96*1024);
  const publish=()=>ctx.schemeSaveComposition(manyName,0,[],items,{});
  const initial=await publish();assert.equal(initial.revision,1);assert.equal((await publish()).revision,1);
  const listing=await ctx.schemeFiles(manyName);assert.deepEqual(Array.from(listing.files),items);
  const body=await checked(await materials('files/799?scheme='+encodeURIComponent(manyName)+'&revision=1',{},viewer));
  assert.equal(await body.text(),text);
  const duplicate=[...items,items[0]];
  await assert.rejects(ctx.schemeSaveComposition(manyName,1,[],duplicate,{}),/повторяются/);
  assert.equal((await set(manyName)).revision,1);
  const next=await ctx.schemeSaveComposition(manyName,1,items.slice(-2),[],{});assert.equal(next.revision,2);
  assert.deepEqual((await set(manyName)).files,items.slice(-2));
  assert.equal(sql.prepare('SELECT count(*) AS n FROM dgp_material_drafts WHERE scheme=?').get(manyName).n,0);
  assert.equal((await materials('files/799?scheme='+encodeURIComponent(manyName)+'&revision=1',{},viewer)).status,409);
}
console.log('PASS ZIP with 800 documents; paginated commit and read; old single-GET contract, index 799, idempotent retry, duplicate across pages, large-to-small edit.');
ctx.checkSchemeLimits([{size:limit}]);
assert.throws(()=>ctx.checkSchemeLimits([{size:200*MiB},{size:110*MiB}]),/Общий размер комплекта не должен превышать 300 МБ/);
assert.throws(()=>ctx.checkSchemeLimits([{size:limit+1}]),/300 МБ/);
if(process.argv.includes('--large')){
  const padding=new Blob([new Uint8Array(MiB)]),body=new Blob(Array(300).fill(padding));
  const makePdf=(size)=>new Blob(['%PDF-1.6\n',body.slice(0,size-14),'%%EOF']);
  const [file]=await ctx.schemeFileChoices([raw('Карта.pdf',makePdf(limit))]);
  const spec=await upload(file);
  await checked(await write({scheme:'Граница PDF',baseRevision:0,keep:[],files:[spec],publicReview:true}));
  assert.equal((await set('Граница PDF')).files[0].size,limit);
  const tooBig=await write({scheme:'Выше границы',baseRevision:0,keep:[],files:[spec,added[0]],publicReview:true});
  assert.equal(tooBig.status,413);assert.equal((await set('Выше границы')).revision,0);
  // Size the PDF so a stored ZIP (local header, directory and EOCD) is exactly 300 MiB.
  const path='Map.pdf',size=limit-98-2*path.length;
  const archive=await ctx.intakeStoreLargeZip([{path,size,read:async()=>makePdf(size)}]);
  assert.equal(archive.size,limit);
  const [doc]=await ctx.schemeFileChoices([raw('Комплект.zip',archive)]);
  assert.equal(doc.size,size);
  const zipped=await upload(doc);
  await checked(await write({scheme:'Граница ZIP',baseRevision:0,keep:[],files:[zipped],publicReview:true}));
  assert.equal((await set('Граница ZIP')).files[0].size,size);
  console.log('PASS 300 MiB PDF and 300 MiB ZIP parsed, uploaded in chunks and committed; server rejects final composition above 300 MiB.');
}else console.log('PASS 300 MiB client boundaries. Use --large to exercise real 300 MiB PDF and ZIP uploads.');
