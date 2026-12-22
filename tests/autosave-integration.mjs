import assert from 'node:assert/strict';
import {readFileSync, readdirSync} from 'node:fs';
import {createContext,runInContext} from 'node:vm';
import {setTimeout as delay} from 'node:timers/promises';
import {DatabaseSync} from 'node:sqlite';
import {timingSafeEqual} from 'node:crypto';
import worker from '../server/archive/worker.mjs';

// Real client mutations and archive protocol, real Worker HTTP handler, temporary SQLite
// running the repository migrations. Only IndexedDB, R2 and HTTP transport are substituted.
const page=readFileSync(process.argv[2]||new URL('../index.html',import.meta.url),'utf8');
function between(start,end) {
  const a=page.indexOf(start),b=page.indexOf(end,a+start.length);
  assert.ok(a>=0&&b>a,'Missing client code '+start);
  return page.slice(a,b);
}
function getFn(name) {
  const a=page.search(new RegExp('^(?:async )?function '+name+'\\(', 'm'));
  assert.ok(a>=0,'Missing '+name);
  const lineEnd=page.indexOf('\n',a);
  if(page.slice(a,lineEnd).endsWith('}'))return page.slice(a,lineEnd);
  return page.slice(a,page.indexOf('\n}',lineEnd)+2);
}
const testPassword=crypto.randomUUID();
function fixture() {
  const db=new DatabaseSync(':memory:');
  const migrations=new URL('../server/archive/drizzle/', import.meta.url);
  for(const name of readdirSync(migrations).filter(n=>n.endsWith('.sql')).sort())db.exec(readFileSync(new URL(name,migrations),'utf8'));
  const statement=(sql,args=[])=>({
    bind:(...values)=>statement(sql,values),
    first:async()=>db.prepare(sql).get(...args)||null,
    all:async()=>({results:db.prepare(sql).all(...args)}),
    run:async()=>({meta:{changes:db.prepare(sql).run(...args).changes}}),
    execute:()=>({results:db.prepare(sql).all(...args),meta:{changes:db.prepare('SELECT changes() n').get().n}})
  });
  const DB={prepare:statement,async batch(stmts){
    db.exec('BEGIN');try{const results=stmts.map(stmt=>stmt.execute());db.exec('COMMIT');return results;}
    catch(e){db.exec('ROLLBACK');throw e;}
  }};
  crypto.subtle.timingSafeEqual||=((a,b)=>timingSafeEqual(new Uint8Array(a),new Uint8Array(b)));
  const env={DB,BUCKET:{head:async()=>({size:1}),get:async()=>null},
    DGP_ADMIN_PASSWORD:testPassword,DGP_OPERATOR_PASSWORD:testPassword,DGP_OBSERVER_PASSWORD:testPassword};
  async function call(method,path,token='',body) {
    return worker.fetch(new Request('https://fixture.test/api/'+path,{method,headers:{
      ...(token?{Authorization:'Bearer '+token}:{}),...(body?{'Content-Type':'application/json'}:{})},
      body:body?JSON.stringify(body):undefined}), env);
  }
  return {db,env,call};
}
const fx=fixture(),objects=new Map(),sampleName='REGRESSION-XML-PDF/2026';
fx.env.BUCKET={
  async head(k){const b=objects.get(k);return b?{size:b.size}:null},
  async get(k){const b=objects.get(k);return b?{size:b.size,body:b.stream(),json:async()=>JSON.parse(await b.text())}:null},
  async put(k,v){const b=v instanceof ReadableStream?await new Response(v).blob():new Blob([v]);objects.set(k,b);return {}}
};
async function account(login){
  const res=await fx.call('POST','staff/login','',{login,password:testPassword});
  assert.equal(res.status,200);return res.json();
}
const op=await account('operator'),admin=await account('dit-admin'),obs=await account('observer');
let packageUploadToken=op.token;
const packageCtx=createContext({crypto,TextEncoder,Blob,Uint8Array,DataView,ArrayBuffer,
  onlineCheck:assert.ok,
  intakeRequest:async(path,method,body)=>{
    const headers={Authorization:'Bearer '+packageUploadToken,'Content-Type':typeof body==='string'?'application/json':'application/octet-stream',
       'Content-Length':String(typeof body==='string'?Buffer.byteLength(body):body.size)};
    const res=await worker.fetch(new Request('https://isolated.example/api/application-packages/'+path+'?generation=2',{method,headers,body}),fx.env);
    assert.ok(res.ok,'Package upload: '+res.status);return res;
  }
});
runInContext(between('const intakeChunkSize=','async function intakeExampleMap(')+
  getFn('intakeHash')+getFn('intakeParts')+getFn('intakeUpload')+getFn('intakeStoreLargeZip'),packageCtx);
const raws={'request.xml':'<ServiceApplication><ServiceNumber>'+sampleName+'</ServiceNumber></ServiceApplication>',
  'attachment-1.pdf':'%PDF-1.6\nsynthetic attachment one\n%%EOF','attachment-2.pdf':'%PDF-1.6\nsynthetic attachment two\n%%EOF'};
const zip=await packageCtx.intakeStoreLargeZip(Object.entries(raws).sort().map(([path,text])=>({path,size:Buffer.byteLength(text),read:async()=>new Blob([text])})));
const packaged=await packageCtx.intakeParts(zip);
const cads=['77:10:1234567:1','77:10:1234567:2'];
const source={datasetRevision:'isolated-race',cases:[]};
const resource='Теплоснабжение';
function tab(who) {
  const cache={state:{schema:2,version:1,sourceRevision:source.datasetRevision,cases:[],employee:who.name,
    staff:[op.name,admin.name],roles:{[op.name]:op.role,[admin.name]:admin.role,[obs.name]:obs.role},counters:{},lastNum:200,
    resources:[resource],catalogs:{ksio:{files:1,count:1,version:1,title:'synthetic'},parcels:{files:1,count:2,version:1,title:'synthetic'}},runs:[]}};
  const controls={offline:false,loseAck:false,delay:0,log:[]},form={inert:false,elements:[{type:"text",disabled:false},{type:"submit",disabled:false}]};
  const ctx=createContext({console,crypto,Response,Request,URL,AbortSignal,AbortController,Blob,structuredClone,Date,setTimeout,clearTimeout,
    navigator:{onLine:true},onlineClock:()=>Math.floor(Date.now()/1000),day:()=> '20.12.2026',roleMayHandle:()=>true,intakeExample:()=>false,staffOverlay:()=>{},
    staffNow:()=>who,onlineMode:()=>true,isOnlineWorkspace:()=>true,ownCase:()=>true,onlineManifest:async()=>source,
    intakeExampleMap:async()=>{},onlineReady:async()=>{},catalogHeadState:async()=>{},onlineCatalogData:async kind=>({kind,byCad:new Map(cads.map(n=>[n,{cad:n,act:'Тестовая схема'}]))}),
    archiveRemember:()=>{},archiveNotifyOtherTabs:()=>{},archiveSchedule:()=>{},toast:()=>{},refreshState:()=>{},
    $:selector=>selector==='#form'?form:null,
    window:{DGP_ARCHIVE_ORIGIN:'https://isolated.example',addEventListener(){}},
    onlineTransaction:async(keys,writable,fn)=>{
      const copy=structuredClone(cache),values=Object.fromEntries(keys.map(k=>[k,copy[k]]));
      const result=fn(values,{put:(v,k)=>{copy[k]=structuredClone(v)}});
      if(writable)Object.assign(cache,copy);
      return result;
    },
    fetch:async(url,init)=>{
      const path=new URL(url).pathname,method=init?.method||'GET';
      assert.equal(new URL(url).hostname,'isolated.example');
      if(controls.offline&&method==='PUT')throw new Error('test network offline');
      const res=await worker.fetch(new Request(url,init),fx.env);
      if(method==='PUT') {
        controls.log.push({status:res.status,path,request:JSON.parse(init.body)});
        if(controls.delay)await delay(controls.delay);
        if(controls.loseAck||controls.loseOnPhase===controls.log.at(-1).request.check.phase||
           (controls.loseOnIssued&&controls.log.at(-1).request.snapshot.docNo)){
          controls.loseAck=false;delete controls.loseOnPhase;delete controls.loseOnIssued;throw new Error('test lost server confirmation');
        }
      }
      return res;
    }
  });
  const functions=[
    'phase','onlineCheck','onlineText','onlineExampleCase','onlineActor','onlineVisible','onlineState','onlineOperate','onlineCreateCase',
    'onlineNextNum','caseIntakeData','onlineRequireCatalogs','onlineAssignFields','onlineIdentify','onlineReviewKey','xmlServiceNumber','applicationNumber','defaultDocumentBasis','queueInspection',
    'registryHistoricSnapshot','mergeRegistry','refreshRegistry','archiveNewId','archiveRandomHex','archivePublicCheck','archiveCadastralNumber',
    'archivePublicStatus','archiveSendInspection','archiveDeliver','confirmAttachment','onlineApi','runOnlineApi','validate3','drainChecksBeforeLogout','archiveDrain','archiveFlush','archiveLocalInspections','statusText'
  ];
  const code=["'use strict';",
   "const OPERATOR='Оператор',STATE_OPERATOR='Оператор с доступом к состоянию заявки',ADMIN='Администратор',onlineContext={},archiveRecordKey='q',registryRejectionKey='r';",
   "const archiveWritePaths=new Set(['/case','/cases/new','/cases/attach','/examples/repeat']),archiveSourceIds=new Set(),archiveCache=new Map(),archiveDeliveries=new Map(),archiveIdPattern=/^[a-f0-9-]{36}$/;",
   "let registryPull,registryPullToken='',registryReadAt=0,archiveMutations=0,operation=false,draft=null,writing=null,caseWrite=null,draftTimer,archivePump,archiveAgain=false,archiveForceNext=false;let db={};",
   between('const recordFields =','function queueInspection('),between('const onlineStage1 =','const onlineContext ='),between('const resTypes =','let clockSkew='),
   between("const UNKNOWN=","const toText=" ).split('\n').slice(0,1).join('\n'),between('const toText=','const cadKey='),page.match(/^const cadKey=.*$/m)[0],
   between('function cadRows(c){','function idExport('),page.match(/^const isWaiting =.*$/m)[0],functions.map(getFn).join('\n'),"const api=onlineApi;",
   between('function editableFields(c){',"window.addEventListener('beforeunload'"),between('async function updateCase(', "document.addEventListener('change'")];
  runInContext(code.join('\n'),ctx);
  return {ctx,controls,cache,form,api:ctx.onlineApi,async read(){await ctx.refreshRegistry(source,true);return (await ctx.onlineApi('/state')).cases;}};
}
const a=tab(op),b=tab(admin),o=tab(obs);
const expectedNumberLabel='Входящий номер заявки (номер с mos.ru или номер от РСО)';
const expectedNumberHelp='Указать номер заявки, поданной с портала mos.ru – значение взять из поля ServiceNumber в xml заявки с mos.ru. Или указать номер заявки, поданной через сайт РСО.';
function assertNumberCaption(html){
  const visibleText=html.replace(/<[^>]+>/g,'').replace(/\s+/g,' ');
  assert.equal(visibleText.split(expectedNumberLabel).length-1,1,'The visible caption should appear exactly once');
  assert.match(html,/<small\b[^>]*>\(номер с mos\.ru или номер от РСО\)<\/small>/);
  const tooltip=html.match(/<[^>]+\brole="tooltip"[^>]*>([^<]*)<\//);
  assert.equal(tooltip?.[1],expectedNumberHelp);
  const id=tooltip[0].match(/\bid="([^"]+)"/)?.[1];
  assert.ok(id,'Expected an identified tooltip');
  const buttons=html.match(/<button\b[^>]*>\?<\/button>/g)||[];
  assert.ok(buttons.some(tag=>tag.includes('type="button"') && tag.includes('aria-label=') && tag.includes('aria-describedby="'+id+'"')),'Expected an accessible question-mark button linked to this tooltip');
  return id;
}
// Exercise the add dialog's actual submission callback. DOM rendering and XML parsing
// are substituted; package upload, duplicate checks and registry saves use the Worker.
function addDialog(browser,readXml=async()=>({serviceNumber:sampleName,applicationDate:'2026-12-20',cads:cads.slice(0,1)})) {
  const input={value:''},form={elements:{serviceNumber:input}};
  let save,selection,html,state,uid;
  const view=createContext({
    ...browser.ctx, db:{resources:[resource]}, canEdit:()=>true, $:()=>form,
    opt:()=>'',button:()=>'',attachmentPicker:()=>'',modal:(_,content)=>{html=content},
    bindAttachmentForm:(_,submit,change)=>{save=submit;selection=change},
    useState:value=>{state=value},
    api:async(path,body)=>{const res=await browser.api(path,body);uid=res.uid;return res},
    intakeXml:readXml,
    intakePack:packageCtx.intakeStoreLargeZip,intakeParts:packageCtx.intakeParts,intakeUpload:packageCtx.intakeUpload
  });
  runInContext(page.match(/^const esc=.*$/m)[0]+'\n'+between('function xmlServiceNumber(', 'function defaultDocumentBasis(')+between('const intakeChunkSize=','async function intakeExampleMap(')+
    ['intakePath','intakeFileSet','intakeAttachFiles','v8NewCase','staffFetch'].map(getFn).join('\n'),view);
  view.v8NewCase();
  assertNumberCaption(html);
  assert.equal([...html.matchAll(/<input\b[^>]*name="(?:serviceNumber|incoming)"/g)].length,1);
  return {
    input, select:files=>selection(files),
    async submit(files=[]){
      await save(files,{resource,object:'Synthetic',cads:'',serviceNumber:input.value},{});
      return state.cases.find(c=>c.uid===uid);
    }
  };
}
const files=Object.entries(raws).map(([name,content])=>new File([content],name));
const xmlDialog=addDialog(a);
const pendingPreview=xmlDialog.select(files);
await xmlDialog.select([]);await pendingPreview;
assert.equal(xmlDialog.input.value,'');
await xmlDialog.select(files);
assert.equal(xmlDialog.input.value,sampleName);
await xmlDialog.select([]);
assert.equal(xmlDialog.input.value,'');
xmlDialog.input.value='different-number';xmlDialog.input.oninput();
await xmlDialog.select(files);
assert.equal(xmlDialog.input.value,'different-number');
await assert.rejects(xmlDialog.submit(files),/XML/);
assert.equal(fx.db.prepare('SELECT count(*) AS n FROM dgp_registry').get().n,0);
xmlDialog.input.value='';xmlDialog.input.oninput();
const card=await xmlDialog.submit(files);
assert.equal(card.incoming,sampleName);assert.equal(card.serviceNumber,sampleName);
assert.equal(card.packageId,packaged.id);
await a.ctx.updateCase(card,'take');
for(const t of [a,b,o])assert.equal(t.ctx.statusText((await t.read())[0]),'Данные заявки');
card.applicant='Получено до сбоя';a.ctx.queueDraft(card);
a.controls.loseAck=true;
await assert.rejects(a.ctx.flushDrafts(),e=>e.status===503);
const id=card.uid;
assert.equal((await b.read())[0].applicant,'Получено до сбоя');
a.controls.offline=true;
await assert.rejects(a.ctx.drainChecksBeforeLogout());
assert.equal(Object.values(a.cache.q).length,1);
assert.ok(Object.values(a.cache.q).some(x=>x.savedRevision<x.revision));
card.applicant='Последняя редакция после сбоя';card.cads=cads;a.ctx.queueDraft(card);
a.controls.offline=false;
a.controls.loseOnPhase=2;
await assert.rejects(a.ctx.updateCase(card,'register',{fields:a.ctx.editableFields(card)}),e=>e.status===503&&e.pendingTransition==='register');
assert.deepEqual(a.form.elements.map(el=>el.disabled),[true,false]);
assert.equal((await b.read())[0].id,'2026/000001');
await a.ctx.updateCase(card,'register',{fields:a.ctx.editableFields(card)});
assert.equal(card.id,'2026/000001');assert.equal(card.basis,sampleName);
const identified=(await o.read())[0];assert.equal(o.ctx.statusText(identified),'Проверка заявки');
assert.deepEqual([...identified.cads],cads);assert.equal(identified.applicant,card.applicant);
const stale=(await b.read())[0];
await a.ctx.updateCase(card,'check');
await assert.rejects(b.api('/case',{num:stale.num,rev:stale.rev,op:'back'}),e=>e.status===409);
assert.equal((await o.read())[0].checked,card.checked);
Object.assign(card,{kind:'Ручной',actions:'Тестовые мероприятия',border:'Не определено',result:'Не определено',note:'Тестовое заключение'});
a.ctx.queueDraft(card);
a.controls.delay=300;
a.form.elements.forEach(el=>{el.disabled=false;}); // the next rendered stage has fresh form controls
a.controls.loseOnIssued=true;
await assert.rejects(a.ctx.updateCase(card,'issue',{fields:a.ctx.editableFields(card)}),e=>e.status===503&&e.pendingTransition==='issue');
assert.deepEqual(a.form.elements.map(el=>el.disabled),[true,false]);
const lostIssue=(await o.read())[0];
assert.equal(lostIssue.docNo,'Z 2026/000001');
await a.ctx.updateCase(card,'issue',{fields:a.ctx.editableFields(card)});
assert.equal(card.docAt,lostIssue.docAt);
assert.equal(card.docNo,'Z 2026/000001');
const finish=a.ctx.updateCase(card,'finish',{route:'Направить в проектный офис',fields:a.ctx.editableFields(card)});
let allowedToLogout=false;
const signoutDrain=a.ctx.drainChecksBeforeLogout().then(()=>{allowedToLogout=true;});
await delay(60);assert.equal(allowedToLogout,false);
await Promise.all([finish,signoutDrain]);
assert.equal((await fx.call('POST','staff/logout',op.token,{})).status,200);
assert.equal((await fx.call('GET','registry',op.token)).status,401);
const after=tab(await account('observer')),final=(await after.read())[0];
assert.equal(after.ctx.statusText(final),'Проектный офис');assert.equal(final.docNo,card.docNo);
assert.equal(final.packageId,packaged.id);assert.equal(final.uid,id);
assert.equal(a.cache.state.counters['2026'],1);
assert.equal(final.docNo,lostIssue.docNo);
const stored=await fx.call('GET','application-packages/files/'+final.packageId,obs.token);
assert.equal(stored.status,200);
assert.deepEqual(Buffer.from(await stored.arrayBuffer()),Buffer.from(await zip.arrayBuffer()));
assert.equal(fx.db.prepare('select count(*) AS n from dgp_checks').get().n,1);
assert.equal(fx.db.prepare('select count(*) AS n from dgp_registry').get().n,1);
assert.ok(a.controls.log.every(r=>r.status===200));
console.log('PASS isolated client + Worker/SQLite: XML and two PDFs survive draft/accept/register/issue/finish/logout and download byte-for-byte; ACK loss followed by changed drafts/retry; offline logout blocked, successful signout revoked session; roles share same card/status, stale editor refused; one persistent case.');

// A manually entered external number is shared with the XML import namespace. Separate
// browser caches must retain both the inactive original and its re-registered successor.
fx.env.DGP_OPERATOR_2_PASSWORD=testPassword;
const second=await account('operator-2'),special=tab(second),ordinary=tab(await account('operator'));
const external='RSO-INTEGRATION-STATE/2026',internal='incoming-internal-0123';
const body={resource,object:'Manual original',incoming:internal,serviceNumber:external,requestId:'manual-state-test-id'};
const original=await ordinary.api('/cases/new',body);
const own=original.state.cases.find(v=>v.uid===original.uid);
assert.equal(own.serviceNumber,external);assert.equal(own.incoming,internal);
const selected=(await special.read()).find(v=>v.uid===original.uid);
const duplicate=await fx.call('POST','registry/service-number',second.token,{serviceNumber:external});
assert.equal(duplicate.status,409);assert.equal((await duplicate.json()).code,'duplicate_service_number');
await assert.rejects(special.api('/cases/new',{...body,requestId:'different-client-duplicate'}),e=>e.status===409);
const button={},issue={isConnected:true},dialog={addEventListener(){},removeEventListener(){}};
Object.assign(special.ctx,{dlg:dialog,modal(){},pairs(){return ''},button(){return ''},
  $:sel=>sel==='#inactiveConfirm'?button:issue,intakeServiceNumber:c=>c.serviceNumber});
runInContext(page.match(/^const caseNumberLabel\s*=.*$/m)[0]+'\n'+getFn('staffFetch')+'\n'+getFn('askDeactivateCase'),special.ctx);
special.ctx.askDeactivateCase(selected);
assert.equal(typeof button.onclick,'function');await button.onclick();assert.equal(issue.textContent,undefined);
for(const browser of [ordinary,special,b,o]){
  const inactive=(await browser.read()).find(v=>v.uid===original.uid);
  assert.equal(browser.ctx.statusText(inactive),'Неактивна');assert.ok(inactive._registryReadOnly);
  assert.equal(inactive.serviceNumber,external);assert.equal(inactive.object,'Manual original');
}
assert.equal((await fx.call('POST','registry/service-number',second.token,{serviceNumber:external})).status,200);
const replacement=await ordinary.api('/cases/new',{...body,object:'Replacement'});
assert.notEqual(replacement.uid,original.uid);
for(const browser of [ordinary,special,b,o,tab(await account('observer'))]){
  const cards=(await browser.read()).filter(v=>v.serviceNumber===external);
  assert.equal(cards.length,2);
  assert.equal(cards.find(c=>c.uid===original.uid)._registryInactive,true);
  const active=cards.find(c=>c.uid===replacement.uid);
  assert.ok(!active._registryInactive);assert.equal(active.object,'Replacement');
}
const withoutExplicit=await ordinary.api('/cases/new',{resource,object:'Manual fallback',incoming:'RSO-only-test',requestId:'fallback-case-token'});
assert.equal(withoutExplicit.state.cases.find(c=>c.uid===withoutExplicit.uid).serviceNumber,'RSO-only-test');
console.log('PASS manual ServiceNumber and incoming fallback, server uniqueness across clients, status-role confirmation, read-only inactive case and same-number re-registration visible in independent sessions.');

const manualDialog=addDialog(ordinary);
manualDialog.input.value='  MOS-MANUAL-001  ';
const manualCard=await manualDialog.submit();
assert.equal(manualCard.incoming,'MOS-MANUAL-001');assert.equal(manualCard.serviceNumber,manualCard.incoming);
const duplicateDialog=addDialog(special);
for(const number of [sampleName,manualCard.incoming,'RSO-only-test']){
  duplicateDialog.input.value=number;
  await assert.rejects(duplicateDialog.submit(),e=>e.status===409);
}
const optionalCard=await addDialog(ordinary).submit();
assert.equal(optionalCard.incoming,'');assert.equal(optionalCard.serviceNumber,'');
console.log('PASS add dialog: one optional number, manual input and XML stored consistently, mismatch blocked, active XML/manual/legacy duplicates rejected.');


// Render the actual editable, read-only, historical and rejected case data sections.
// Unrelated panels and controls are omitted so their separate numbers do not affect the counts.
const caseView=createContext({
  main:{}, stages:['Данные заявки','Проверка заявки','Заключение'],
  isOnlineWorkspace:()=>true, stamp:()=>'', status:()=>'', icon:()=>'', back:()=>'',
  cadFields:()=>'', cadRows:()=>[''], printableCads:()=>'', onlineResourceField:()=>'',
  stepper:()=>'', onlineCaseFiles:()=>'', sourceInfo:()=>'',
  onlineExamplesData:{applications:[]},canAttachCase:()=>false,intakeDownloadButton:()=>'',onlineRecordedWalkthrough:()=>'',
  intakeExample:c=>c.exampleId==='original'?{serviceNumber:'MOS-ORIGINAL-006'}:null
});
runInContext([
  page.match(/^const esc=.*$/m)[0],
  between('function xmlServiceNumber(', 'function defaultDocumentBasis('),
  between('const labelOf=', 'const back='),
  getFn('intakeServiceNumber'),getFn('intakePackage'),
  between('const dataPanel=', 'function reachedCaseStage('),
  getFn('regForm'),getFn('readonlyStage'),getFn('rejectedCard'),
  'this.historyPanel=dataPanel;', 'this.materialsPanel=('+getFn('onlineCaseFiles')+');'
].join('\n'),caseView);
for(const [fields,number,locked] of [
  [{serviceNumber:'MOS-XML-001',incoming:'LOCAL-OLD-001',packageId:'a'.repeat(64)},'MOS-XML-001',true],
  [{serviceNumber:'MANUAL-002',incoming:'MANUAL-002'},'MANUAL-002',true],
  [{incoming:'OLD-ONLY-003'},'OLD-ONLY-003',false],
  [{exampleId:'original',incoming:'INTERNAL-SEED'},'MOS-ORIGINAL-006',true],
  [{},'',false]
]){
  const card=Object.freeze({num:1,id:'A-1',rejectStage:1,...fields});
  const edit=caseView.regForm(card);
  caseView.rejectedCard(card);
  const readOnly=[caseView.historyPanel(card),caseView.readonlyStage(card,1),caseView.main.innerHTML,caseView.materialsPanel(card)];
  const tips=new Set();
  for(const html of [edit,...readOnly]){
    const tip=assertNumberCaption(html);
    assert.ok(!tips.has(tip),'Separate instances need distinct tooltip IDs');
    tips.add(tip);
    assert.doesNotMatch(html,/Идентификатор заявки на mos\.ru|Входящий идентификатор заявки|Номер заявки РСО/);
    if(number)assert.equal(html.split(number).length-1,1);
    if(fields.incoming && fields.incoming!==number)assert.ok(!html.includes(fields.incoming));
  }
  const label=[...edit.matchAll(/<label\b[^>]*>[\s\S]*?<\/label>/g)].find(([markup])=>markup.replace(/<[^>]+>/g,'').includes(expectedNumberLabel));
  assert.ok(label,'Expected a label for the single number input');
  assert.doesNotMatch(label[0],/<button\b/);
  const controlId=label[0].match(/\bfor="([^"]+)"/)?.[1];
  assert.ok(controlId,'Number label should identify its input');
  const numberControl=(edit.match(/<input\b[^>]*>/g)||[]).find(tag=>tag.includes('id="'+controlId+'"'));
  assert.ok(numberControl);
  assert.equal(numberControl.includes('data-case-field="incoming"'),!locked);
  assert.equal(/\breadonly\b/i.test(numberControl),locked);
  assert.ok(numberControl.includes('value="'+number+'"'));
  for(const html of readOnly){
    const entry=[...html.matchAll(/<dt\b[^>]*>([\s\S]*?)<\/dt>\s*<dd>([\s\S]*?)<\/dd>/g)]
      .find(([,caption])=>caption.replace(/<[^>]+>/g,'').includes(expectedNumberLabel));
    assert.ok(entry,'Expected a labelled number in read-only data');
    assert.equal(entry[2].replace(/<[^>]+>/g,''),number||'Не указано');
  }
}
console.log('PASS unified number caption and accessible help in add, edit, read-only and application materials; XML, archive, manual, legacy and missing values.');

// PDF-only applications have the same numbering rules as a manual card with no files.
const freshSession=await account('operator');
packageUploadToken=freshSession.token;
const fresh=tab(freshSession);
const pdfs=[new File(['%PDF-1.6 fixture'], 'contract.pdf')];
for(const number of ['', 'PDF-ONLY-123']){
  const d=addDialog(fresh);
  d.input.value=number;
  const result=await d.submit(pdfs);
  assert.equal(result.serviceNumber,number);
  const visible=(await o.read()).find(c=>c.uid===result.uid);
  assert.equal(visible.serviceNumber,number);
  assert.equal(visible.packageId,result.packageId);
  const download=await fx.call('GET','application-packages/files/'+visible.packageId,obs.token);
  assert.equal(download.status,200);
  assert.ok(Buffer.from(await download.arrayBuffer()).includes(Buffer.from('%PDF-1.6 fixture')));
}
const repeat=addDialog(fresh);
repeat.input.value='PDF-ONLY-123';
await assert.rejects(repeat.submit(pdfs),e=>e.status===409);
const beforeInvalid=fx.db.prepare('SELECT count(*) AS n FROM dgp_registry').get().n;
const noNumber=addDialog(fresh,async()=>null);
noNumber.input.value='MANUAL-2026';
await assert.rejects(noNumber.submit([new File(['<Application/>'],'application.xml')]),/ServiceNumber/);
assert.equal(fx.db.prepare('SELECT count(*) AS n FROM dgp_registry').get().n,beforeInvalid);
console.log('PASS PDF-only with manual or pending number, observer download, duplicates, and rejection of XML lacking ServiceNumber.');

// Bulk import has two pickers. Drive their common submit handler with a real ZIP
// and a webkitdirectory selection; only the file picker DOM is simulated.
const {createRequire}=await import('node:module');
const Zip=createRequire(import.meta.url)('../assets/vendor/jszip-3.10.1.min.js');
const sax=createRequire(import.meta.url)('../assets/vendor/sax-1.6.1.js');
const xmlWorker=readFileSync(new URL('../assets/application-xml-worker.js',import.meta.url),'utf8');
async function parseXmlFile(blob){
  let reply;
  const self={postMessage:data=>{reply=data}};
  runInContext(xmlWorker,createContext({self,importScripts:()=>{},sax,TextDecoder,Uint8Array}));
  await self.onmessage({data:{blob,serviceCodes:{}}});
  if(reply.error)throw Error(reply.error);
  return reply.result;
}
async function importFromPicker(files,folder){
  let toastMessage='';
  const info={textContent:''},submit={},form={elements:{resource:{value:resource}},querySelector:()=>submit};
  const widgets={'#intakeForm':form,'#intakeProgress':info,
    '#intakeInput':{files:folder?[]:files},'#intakeFolder':{files:folder?files:[]}};
  const ctx=createContext({...bulkOperator.ctx,operation:false,archiveMutations:0,db:{resources:[resource]},
    ArrayBuffer,Uint8Array,TextDecoder,canEdit:()=>true,modal:()=>{},opt:()=>'',staffHasAdmin:()=>false,$:s=>widgets[s],
    dlg:{addEventListener(){},removeEventListener(){},querySelector:()=>null,close(){}},
    go(){},draw(){},toast:msg=>{toastMessage=msg},useState(){},api:bulkOperator.api,
    intakeParts:packageCtx.intakeParts,intakeUpload:packageCtx.intakeUpload,intakeXml:parseXmlFile,
    schemeZipLibrary:async()=>Zip,intakePack:packageCtx.intakeStoreLargeZip,archiveFlush:async()=>{}});
  runInContext(between('const intakeChunkSize=','async function intakeExampleMap(')+
    ['staffFetch','intakePath','intakeFileSet','intakeOpenZip','intakeReadEntries','intakeReadContainer','intakeOpenForm'].map(getFn).join('\n'),ctx);
  ctx.intakeOpenForm();await form.onsubmit({preventDefault(){}});
  return toastMessage||info.textContent;
}
// This fixture represents a cleared live register with stale private example metadata.
fx.db.exec(`DELETE FROM dgp_registry_inactive;
 DELETE FROM dgp_registry_service_numbers; DELETE FROM dgp_registry; DELETE FROM dgp_checks;
 INSERT OR IGNORE INTO dgp_registry_initializations(version) VALUES(2),(3)`);
const bulkOperator=tab(freshSession),bulkObserver=tab(obs);
assert.equal((await bulkObserver.read()).length,0);
const exampleIds=['archive-ws-01','archive-ws-02','archive-dr-03','archive-dr-04','archive-el-05',
  'archive-el-06','archive-ht-07','archive-ht-08','archive-ht-09'];
const oldNumbers=exampleIds.map((_,i)=>'BULK-RETIRED-'+(i+1));
fx.env.DGP_EXAMPLE_SERVICE_NUMBERS=JSON.stringify(Object.fromEntries(exampleIds.map((id,i)=>[id,oldNumbers[i]])));
const xmlFor=n=>'<Envelope><Request><ServiceNumber>'+n+'</ServiceNumber></Request></Envelope>';
const bulkZip=new Zip();
for(const number of oldNumbers.slice(0,8)){
  bulkZip.file(number+'/request.xml',xmlFor(number));
  bulkZip.file(number+'/contract.pdf','%PDF fixture');
}
const uploadedZip=new File([await bulkZip.generateAsync({type:'nodebuffer'})],'export.zip');
assert.equal(await importFromPicker([uploadedZip],false),'Добавлено заявок: 8');
const allDuplicates=await importFromPicker([uploadedZip],false);
assert.match(allDuplicates,/уже есть заявки/);
for(const number of oldNumbers.slice(0,8))assert.ok(allDuplicates.includes(number),number);

const fromFolder=new File([xmlFor(oldNumbers[8])],'request.xml');
Object.defineProperty(fromFolder,'webkitRelativePath',{value:'another-package/request.xml'});
assert.equal(await importFromPicker([fromFolder],true),'Добавлено заявок: 1');
assert.match(await importFromPicker([fromFolder],true),new RegExp(oldNumbers[8]+'.*уже есть в Реестре'));
assert.deepEqual((await bulkObserver.read()).map(c=>c.serviceNumber).sort(),oldNumbers.slice().sort());
console.log('PASS bulk ZIP (eight applications) and folder: stale example metadata does not claim numbers; all accepted once, repeats blocked and original cards visible to observer.');
