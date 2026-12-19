const pagesOrigin = "https://denisdarenskikh.github.io";
const maxPayloadBytes = 96 * 1024;
const maxEvidence = 1000;
const creationsPerHour = 120;

const caseSources = new Set([
  "manual", "school", "library", "archive-ws-01", "archive-ws-02",
  "archive-dr-03", "archive-dr-04", "archive-el-05", "archive-el-06",
  "archive-ht-07", "archive-ht-08", "archive-ht-09",
]);
const resources = new Set([
  "Теплоснабжение", "Электроснабжение", "Водоснабжение", "Водоотведение", "Газоснабжение", "Другой ресурс",
]);
const workflows = new Set([null, "Вернуть в РСО", "Направить в проектный офис", "Отклонена", "Завершена"]);
const documents = new Set([null, "Заключение", "Уведомление", "Решение об отклонении"]);
const outcomes = new Set([null, "Установлено соответствие КСИО", "Установлено несоответствие КСИО", "Не определено"]);
const borders = new Set([null, "Входит в границы КСИО", "Не входит в границы КСИО", "Не определено"]);
const catalogs = new Set([null, "v8-original", "previous", "updated"]);
const uuidV4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const cadastral = /^(?:\d{2}:\d{2}:\d{5,9}:\d{1,12}|\d{11,24})$/;
const fields = [
  "schema", "source", "resource", "phase", "localNumber", "registeredAt", "completedAt",
  "workflow", "document", "documentDate", "outcome", "border", "catalog", "evidence", "caseNumber", "documentNumber",
];

class ApiError extends Error {
  constructor(status, message, extra = {}) {
    super(message);
    this.status = status;
    this.extra = extra;
  }
}

function exactKeys(object, keys) {
  return object !== null && typeof object === "object" && !Array.isArray(object)
    && Object.keys(object).length === keys.length && keys.every(key => Object.hasOwn(object, key));
}

function isTimestamp(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value)) return false;
  const time = Date.parse(value);
  return Number.isFinite(time) && new Date(time).toISOString() === value;
}

function isDocumentDate(value) {
  if (value === null) return true;
  if (typeof value !== "string" || !/^\d{2}\.\d{2}\.\d{4}$/.test(value)) return false;
  const [day, month, year] = value.split(".");
  return isTimestamp(year + "-" + month + "-" + day + "T00:00:00.000Z");
}

function checkedPayload(body) {
  const validRevision = Number.isSafeInteger(body?.revision) && body.revision > 0;
  if (!exactKeys(body, ["revision", "check"]) || !validRevision) {
    throw new ApiError(400, "Недопустимый формат версии проверки.");
  }
  const value = body.check;
  const identifier = (field, format) => field === null || (typeof field === "string" && format.test(field));
  if (!exactKeys(value, fields) || value.schema !== "dgp-check/v1" || !caseSources.has(value.source)
      || !identifier(value.caseNumber, /^\d{4}\/\d{6,10}$/) || !identifier(value.documentNumber, /^Z \d{4}\/\d{6,10}$/)
      || !resources.has(value.resource) || !Number.isInteger(value.phase) || value.phase < -1 || value.phase > 4
      || !Number.isSafeInteger(value.localNumber) || value.localNumber < 1 || !isTimestamp(value.registeredAt)
      || (value.completedAt !== null && !isTimestamp(value.completedAt)) || !isDocumentDate(value.documentDate)
      || !workflows.has(value.workflow) || !documents.has(value.document) || !outcomes.has(value.outcome)
      || !borders.has(value.border) || !catalogs.has(value.catalog) || !Array.isArray(value.evidence)) {
    throw new ApiError(400, "Поля записи не соответствуют формату архива.");
  }
  if (value.evidence.length > maxEvidence) throw new ApiError(413, "Одна проверка может содержать до 1000 кадастровых номеров.");
  const matchFlag = flag => flag === null || typeof flag === "boolean";
  const evidence = value.evidence.map(item => {
    if (!exactKeys(item, ["cad", "ksio", "parcel"])
        || !(item.cad === null || (typeof item.cad === "string" && cadastral.test(item.cad)))
        || !matchFlag(item.ksio) || !matchFlag(item.parcel)) {
      throw new ApiError(400, "Недопустимые поля кадастровой сверки.");
    }
    return {cad: item.cad, ksio: item.ksio, parcel: item.parcel};
  });
  const clean = Object.fromEntries(fields.map(key => [key, key === "evidence" ? evidence : value[key]]));
  return {revision: body.revision, payload: JSON.stringify(clean)};
}

async function parseBody(request, byteLimit=maxPayloadBytes) {
  if (request.headers.get("Content-Type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    throw new ApiError(415, "Требуется JSON.");
  }
  if (Number(request.headers.get("Content-Length")) > byteLimit) throw new ApiError(413, "Запись слишком велика.");
  const reader = request.body?.getReader();
  if (!reader) throw new ApiError(400, "Отсутствует запись проверки.");
  let bytes = 0;
  let content = "";
  const decoder = new TextDecoder("utf-8", {fatal: true});
  try {
    for (;;) {
      const {done, value} = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > byteLimit) {
        await reader.cancel();
        throw new ApiError(413, "Запись слишком велика.");
      }
      content += decoder.decode(value, {stream: true});
    }
    return JSON.parse(content + decoder.decode());
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError(400, "Не удалось прочитать JSON.");
  } finally {
    reader.releaseLock();
  }
}

async function hash(text) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(bytes), value => value.toString(16).padStart(2, "0")).join("");
}

async function ownerHash(request) {
  const match = /^Bearer ([a-f0-9]{64})$/.exec(request.headers.get("Authorization") || "");
  if (!match) throw new ApiError(401, "Требуется ключ редактирования проверки.");
  return hash(match[1]);
}

function publicRow(row) {
  return {
    id: row.id, revision: row.revision, createdAt: row.created_at, updatedAt: row.updated_at,
    check: JSON.parse(row.payload),
  };
}

function encodeCursor(row) {
  return btoa(row.created_at + "|" + row.id).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
}

function decodeCursor(cursor) {
  if (!/^[\w-]{10,100}$/.test(cursor)) throw new ApiError(400, "Недопустимая страница архива.");
  try {
    const parts = atob(cursor.replace(/-/g, "+").replace(/_/g, "/")).split("|");
    if (parts.length === 2 && isTimestamp(parts[0]) && uuidV4.test(parts[1])) return parts;
  } catch { /* Invalid cursor syntax. */ }
  throw new ApiError(400, "Недопустимая страница архива.");
}

const selectPublic = "SELECT id, revision, created_at, updated_at, payload FROM dgp_checks";
const findRow = (db, id) => db.prepare("SELECT * FROM dgp_checks WHERE id = ?").bind(id).first();

async function listChecks(db, params) {
  const size = params.get("limit") ?? "30";
  if (!/^\d{1,2}$/.test(size) || Number(size) < 1 || Number(size) > 50) throw new ApiError(400, "Размер страницы — от 1 до 50.");
  const limit = Number(size);
  const cursor = params.get("cursor");
  const order = " ORDER BY created_at DESC, id DESC LIMIT ?";
  const statement = cursor === null
    ? db.prepare(selectPublic + order).bind(limit + 1)
    : db.prepare(selectPublic + " WHERE (created_at, id) < (?, ?)" + order).bind(...decodeCursor(cursor), limit + 1);
  const {results} = await statement.all();
  const rows = results.slice(0, limit);
  return {items: rows.map(publicRow), nextCursor: results.length > limit ? encodeCursor(rows.at(-1)) : null};
}

async function saveRecord(db, id, owner, incoming, request) {
  let row = await findRow(db, id);
  const now = new Date();
  const iso = now.toISOString();
  if (!row) {
    const hour = Math.floor(now.getTime() / 3600000);
    // Cloudflare supplies this header. Short-lived counters are the only use of the network identifier.
    const network = await hash("dgp:hour:" + hour + ":" + (request.headers.get("CF-Connecting-IP") || "unknown"));
    const [, inserted] = await db.batch([
      db.prepare(`INSERT INTO dgp_creation_limits(hour, network, attempts) VALUES (?, ?, 1)
        ON CONFLICT(hour, network) DO UPDATE SET attempts = MIN(attempts + 1, ?)`).bind(hour, network, creationsPerHour + 1),
      db.prepare(`INSERT INTO dgp_checks(id,edit_hash,revision,created_at,updated_at,payload)
        SELECT ?,?,?,?,?,? WHERE (SELECT attempts FROM dgp_creation_limits WHERE hour=? AND network=?) <= ?
        ON CONFLICT(id) DO NOTHING`).bind(id, owner, incoming.revision, iso, iso, incoming.payload, hour, network, creationsPerHour),
      db.prepare("DELETE FROM dgp_creation_limits WHERE hour < ?").bind(hour - 1),
    ]);
    if (inserted.meta.changes === 1) return {status: 201, body: {id, revision: incoming.revision}};
    row = await findRow(db, id);
    if (!row) throw new ApiError(429, "Достигнут часовой лимит создания проверок. Синхронизация повторится позже.");
  }
  if (row.work_owner || row.edit_hash !== owner) throw new ApiError(403, "Этот ключ не позволяет изменить проверку.");
  if (incoming.revision > row.revision) {
    const changed = await db.prepare(`UPDATE dgp_checks SET revision=?, updated_at=?, payload=?
      WHERE id=? AND edit_hash=? AND work_owner IS NULL AND revision < ?`).bind(incoming.revision, iso, incoming.payload, id, owner, incoming.revision).run();
    if (changed.meta.changes === 1) return {status: 200, body: {id, revision: incoming.revision}};
    row = await findRow(db, id);
    if (!row) throw new ApiError(404, "Проверка отсутствует.");
    if (row.work_owner || row.edit_hash !== owner) throw new ApiError(403, "Этот ключ не позволяет изменить проверку.");
  }
  if (row.revision === incoming.revision && row.payload !== incoming.payload) {
    throw new ApiError(409, "Эта версия уже содержит другие данные.", {revision: row.revision});
  }
  return {status: 200, body: {id, revision: row.revision}};
}

function send(body, status, origin) {
  const headers = new Headers({
    "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer", Vary: "Origin",
  });
  if (origin === pagesOrigin) {
    headers.set("Access-Control-Allow-Origin", pagesOrigin);
    headers.set("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS");
    headers.set("Access-Control-Allow-Headers", "Authorization, Content-Type");
    headers.set("Access-Control-Max-Age", "600");
  }
  if (status === 429) headers.set("Retry-After", "300");
  return new Response(body == null ? null : JSON.stringify(body), {status, headers});
}

const staffAdmin = 'Администратор';
const staffOwnerName = 'Администратор проекта';
const staffVideoRoster = [
  {name:'Гордеев Сергей Игоревич',role:'Оператор'},
  {name:'Волошина Алена Евгеньевна',role:'Наблюдатель'},
  {name:'Хасанов Михаил Александрович',role:'Оператор'}
];
const staffRoleSet = new Set([staffAdmin,'Оператор','Наблюдатель']);
const validEmail = /^[^\s@]{1,120}@[^\s@.]+(?:\.[^\s@.]+)+$/u;
const staffKey = name => name.trim().replace(/\s+/gu,' ').toLocaleLowerCase('ru-RU').normalize('NFC');
const staffDb = env => typeof env.DB.withSession === 'function' ? env.DB.withSession('first-primary') : env.DB;
function staffSecret() {
  return Array.from(crypto.getRandomValues(new Uint8Array(32)), byte => byte.toString(16).padStart(2,'0')).join('');
}
function staffAuthToken(request) {
  return /^Bearer ([0-9a-f]{64})$/.exec(request.headers.get('Authorization') || '')?.[1] || null;
}
async function staffSession(request, env) {
  const token=staffAuthToken(request);
  if (!token) throw new ApiError(401,'Войдите под своей учётной записью сотрудника.');
  const db=staffDb(env);
  const row=await db.prepare(`SELECT s.name,s.role,s.subject,s.owner FROM dgp_staff_logins a
   JOIN dgp_staff_roles s ON s.subject=a.subject
   WHERE a.digest=? AND a.purpose='session' AND a.expires>?`).bind(await hash(token), Date.now()).first();
  if (!row) throw new ApiError(401,'Сессия истекла или привязка учётной записи изменилась. Войдите снова.');
  return row;
}
async function requireCatalogAdmin(request, env) {
  const who=await staffSession(request,env);
  if (who.role!==staffAdmin) throw new ApiError(403,'Для этого действия нужна роль «Администратор».');
  return who;
}
function staffHTML(title, message, href, label) {
  const safe = value => String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  return new Response('<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+safe(title)+'</title><style>body{margin:8vh auto;padding:24px;max-width:38em;font:17px/1.5 system-ui;color:#172734}a{display:inline-block;background:#174c89;color:white;padding:10px 18px;border-radius:8px;text-decoration:none}h1{font-size:1.55em}</style><main><h1>'+safe(title)+'</h1><p>'+safe(message)+'</p><a target="_top" href="'+safe(href)+'">'+safe(label)+'</a></main></html>',
   {headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'"}});
}
const staffPages = 'https://denisdarenskikh.github.io/dgp/';
function staffRedirect(target) {
  return new Response(null,{status:303,headers:{Location:target,'Cache-Control':'no-store','Referrer-Policy':'no-referrer'}});
}
async function staffLogin(request, env, url) {
  const state=url.searchParams.get('state')||'';
  if (!/^[0-9a-f]{64}$/.test(state)) return staffHTML('Вход сотрудника','Начните вход из раздела «Справочники».',staffPages+'#refs','Открыть ИС ИЦМ');
  const subject=request.headers.get('oai-authenticated-user-id');
  const email=(request.headers.get('oai-authenticated-user-email')||'').trim().toLowerCase();
  if (!subject) return staffHTML('Вход в ИС ИЦМ','Войдите через ChatGPT под учётной записью, которой предоставлен доступ.',
    '/signin-with-chatgpt?return_to='+encodeURIComponent('/staff/login?state='+state),'Войти через ChatGPT');
  const db=staffDb(env);
  const ownerEmail=(env.DGP_ADMIN_OWNER_EMAIL||'').trim().toLowerCase();
  const emailHash=email&&validEmail.test(email)?await hash('staff-email/v1/'+email):null;
  if (ownerEmail && validEmail.test(ownerEmail) && email===ownerEmail) {
    await db.prepare(`INSERT INTO dgp_staff_roles(name_key,name,role,email_hash,subject,owner)
     VALUES(?,?,?,?,?,1) ON CONFLICT(name_key) DO NOTHING`).bind(staffKey(staffOwnerName),staffOwnerName,staffAdmin,emailHash,subject).run();
  } else if (emailHash) {
    await db.prepare('UPDATE dgp_staff_roles SET subject=? WHERE email_hash=? AND subject IS NULL AND owner=0').bind(subject,emailHash).run();
  }
  const who=await db.prepare('SELECT name FROM dgp_staff_roles WHERE subject=?').bind(subject).first();
  if (!who) return staffHTML('Доступ ещё не назначен','Попросите администратора привязать адрес вашей учётной записи к сотруднику МСР.',staffPages+'#refs','Вернуться в ИС ИЦМ');
  const code=staffSecret();
  await db.batch([db.prepare('DELETE FROM dgp_staff_logins WHERE expires<=?').bind(Date.now()),
    db.prepare("INSERT INTO dgp_staff_logins(digest,subject,purpose,expires) VALUES(?,?,'exchange',?)").bind(await hash(code),subject,Date.now()+90000)]);
  return staffRedirect(staffPages+'#staff-login/'+state+'/'+code);
}
async function staffBody(request) {
  const parsed=await parseBody(request);
  if (!parsed || typeof parsed!=='object' || Array.isArray(parsed)) throw new ApiError(400,'Некорректные данные сотрудника.');
  return parsed;
}
async function staffPublic(db) {
  const rows=(await db.prepare('SELECT name,role,owner,email_hash IS NOT NULL AS linked,replacement,version FROM dgp_staff_roles ORDER BY name_key').all()).results || [];
  for (const entry of staffVideoRoster) {
    if (!rows.some(r=>staffKey(r.name)===staffKey(entry.name))) rows.push({...entry,owner:0,linked:0,replacement:null,version:0});
  }
  if (!rows.some(r=>r.owner)) rows.push({name:staffOwnerName,role:staffAdmin,owner:1,linked:1,replacement:null,version:0});
  return {staff:rows};
}
async function staffRoutes(request, env, url, origin) {
  const path=url.pathname;
  if (!env.DB) throw new ApiError(503,'Справочник сотрудников временно недоступен.');
  if (path==='/staff/login' && request.method==='GET') return staffLogin(request,env,url);
  const db=staffDb(env);
  if (path==='/api/staff' && request.method==='GET') return send(await staffPublic(db),200,origin);
  if (path==='/api/staff/exchange' && request.method==='POST') {
    const {code}=await staffBody(request);
    if (!/^[0-9a-f]{64}$/.test(code||'')) throw new ApiError(401,'Код входа недействителен.');
    const subject=(await db.prepare("DELETE FROM dgp_staff_logins WHERE digest=? AND purpose='exchange' AND expires>? RETURNING subject")
     .bind(await hash(code),Date.now()).first())?.subject;
    if (!subject) throw new ApiError(401,'Код входа использован или истёк. Начните вход ещё раз.');
    const who=await db.prepare('SELECT name,role FROM dgp_staff_roles WHERE subject=?').bind(subject).first();
    if (!who) throw new ApiError(403,'Доступ отозван.');
    const token=staffSecret(), expires=Date.now()+8*60*60*1000;
    await db.prepare("INSERT INTO dgp_staff_logins(digest,subject,purpose,expires) VALUES(?,?,'session',?)").bind(await hash(token),subject,expires).run();
    return send({...who,token,expires},200,origin);
  }
  if (path==='/api/staff/session' && request.method==='GET') {
    const who=await staffSession(request,env);return send({name:who.name,role:who.role},200,origin);
  }
  if (path==='/api/staff/logout' && request.method==='POST') {
    const token=staffAuthToken(request);if(token)await db.prepare('DELETE FROM dgp_staff_logins WHERE digest=?').bind(await hash(token)).run();
    return send({ok:true},200,origin);
  }
  if (path==='/api/staff' && request.method==='PUT') {
    await requireCatalogAdmin(request,env);
    const v=await staffBody(request);
    const name=typeof v.name==='string'?v.name.trim().replace(/\s+/gu,' ').normalize('NFC'):'';
    const nameKey=staffKey(name), email=typeof v.email==='string'?v.email.trim().toLowerCase():null;
    const validName=t=>typeof t==='string' && t.length>=2 && t.length<=90 && /^[\p{L}\p{M}][\p{L}\p{M}\p{N}\s.'’()\-]*$/u.test(t);
    if(!validName(name)||!staffRoleSet.has(v.role)||v.email!==undefined&&(email===null||email.length>254||!validEmail.test(email))||
        !Number.isSafeInteger(v.expected)||v.expected<0) throw new ApiError(400,'Проверьте ФИО, адрес учётной записи и роль.');
    if (nameKey===staffKey(staffOwnerName)||email&&email===(env.DGP_ADMIN_OWNER_EMAIL||'').trim().toLowerCase())
      throw new ApiError(409,'Учётная запись владельца закреплена за администратором проекта.');
    const old=await db.prepare('SELECT * FROM dgp_staff_roles WHERE name_key=?').bind(nameKey).first();
    if ((old?.version||0)!==v.expected) throw new ApiError(409,'Другой администратор изменил запись. Обновите справочник.');
    const emailHash=email?await hash('staff-email/v1/'+email):old?.email_hash||null;
    if (v.role===staffAdmin&&!emailHash) throw new ApiError(400,'Укажите адрес учётной записи ChatGPT для входа администратора.');
    if (emailHash && await db.prepare('SELECT 1 FROM dgp_staff_roles WHERE email_hash=? AND name_key<>?').bind(emailHash,nameKey).first())
      throw new ApiError(409,'Эта учётная запись уже привязана к другому сотруднику.');
    const replacement=v.replacement||null;
    if(replacement && (!validName(replacement)||staffKey(replacement)===nameKey))
      throw new ApiError(400,'Выберите другого оператора для открытых дел.');
    if (replacement) {
      const replacementKey=staffKey(replacement);
      const selected=(await db.prepare('SELECT role FROM dgp_staff_roles WHERE name_key=?').bind(replacementKey).first()) ||
        staffVideoRoster.find(r=>staffKey(r.name)===replacementKey) ||
        (replacement==='Оператор реестра'?{role:'Оператор'}:null);
      if(!['Оператор',staffAdmin].includes(selected?.role))throw new ApiError(400,'Для передачи открытых дел нужен действующий оператор.');
    }
    const moving=v.role==='Наблюдатель'&&await db.prepare('SELECT 1 FROM dgp_checks WHERE work_owner=? AND work_open=1 LIMIT 1').bind(nameKey).first();
    if(moving && (!replacement || replacement==='Оператор реестра'))
      throw new ApiError(400,'Для личных рабочих копий выберите сотрудника с учётной записью.');
    const updateRole=db.prepare(`INSERT INTO dgp_staff_roles(name_key,name,role,email_hash,replacement) VALUES(?,?,?,?,?)
      ON CONFLICT(name_key) DO UPDATE SET role=excluded.role, email_hash=excluded.email_hash, replacement=excluded.replacement,
      subject=CASE WHEN dgp_staff_roles.email_hash IS excluded.email_hash THEN dgp_staff_roles.subject ELSE NULL END,
      version=dgp_staff_roles.version+1 WHERE dgp_staff_roles.version=? AND dgp_staff_roles.owner=0`)
      .bind(nameKey,name,v.role,emailHash,replacement,v.expected);
    const ops=[updateRole];
    if(v.role==='Наблюдатель' && replacement){
      ops.push(db.prepare(`UPDATE dgp_checks SET work_owner=?,work_version=work_version+1,work_writer=NULL,work_sequence=0,
        work_snapshot=json_set(work_snapshot,'$.employee',?),updated_at=?
        WHERE work_owner=? AND work_open=1 AND changes()=1`)
        .bind(staffKey(replacement),replacement,new Date().toISOString(),nameKey));
    }
    const [result]=await db.batch(ops);
    if(!result.meta.changes)throw new ApiError(409,'Запись изменилась. Обновите справочник сотрудников.');
    return send(await staffPublic(db),200,origin);
  }
  throw new ApiError(404,'Операция со справочником сотрудников отсутствует.');
}

// Shared, versioned reference data. Staged parts stay inaccessible until the head moves.
const catalogPartLimit = 4096;
const catalogChunkBytes = 4 * 1024 * 1024;
const catalogSingleFeatureBytes = 12 * 1024 * 1024;
const catalogIndexBytes = 1200 * 1024; // below D1's 2 MiB maximum row size
const catalogCoordDepth = {Point:0, MultiPoint:1, LineString:1, MultiLineString:2, Polygon:2, MultiPolygon:3};
const catalogBad = message => { throw new ApiError(400, message); };
const catalogKey = (id, part, digest) => 'catalogs/v1/'+id+'/'+part+'/'+digest+'.geojson';

async function catalogReadJson(req, limit) {
  if(req.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    throw new ApiError(415,'Передайте часть GeoJSON в формате JSON.');
  }
  if(Number(req.headers.get('Content-Length')) > limit) throw new ApiError(413,'Превышен размер части GeoJSON.');
  if(!req.body) catalogBad('Пустой запрос.');
  const reader = req.body.getReader(), decoder = new TextDecoder('utf-8', {fatal:true});
  let bytes = 0, text = '';
  try {
    for(;;) {
      const {done,value} = await reader.read();
      if(done) break;
      bytes += value.byteLength;
      if(bytes > limit) {await reader.cancel(); throw new ApiError(413,'Превышен размер части GeoJSON.');}
      text += decoder.decode(value,{stream:true});
    }
    return {value:JSON.parse(text+decoder.decode()),bytes};
  } catch(e) {
    if(e instanceof ApiError) throw e;
    catalogBad('Не удалось прочитать JSON в кодировке UTF-8.');
  } finally {reader.releaseLock();}
}
function catalogCoordinates(value, depth) {
  if(!Array.isArray(value)) catalogBad('Координаты должны быть массивом.');
  if(depth === 0) {
    if(value.length < 2 || value.length > 4 || !value.every(Number.isFinite) ||
      Math.abs(value[0]) > 180 || Math.abs(value[1]) > 90) catalogBad('Нужны географические координаты GeoJSON в WGS 84.');
    return;
  }
  for(const item of value) catalogCoordinates(item,depth-1);
}
function catalogGeometry(geometry, depth=0) {
  if(geometry === null) return null;
  if(!geometry || typeof geometry !== 'object' || depth > 8) catalogBad('Некорректная геометрия объекта.');
  if(geometry.type==='GeometryCollection') {
    if(!Array.isArray(geometry.geometries)) catalogBad('Некорректная коллекция геометрий.');
    return {type:'GeometryCollection',geometries:geometry.geometries.map(item=>catalogGeometry(item,depth+1))};
  }
  if(typeof geometry.type!=='string' || !Object.hasOwn(catalogCoordDepth,geometry.type)) catalogBad('Неизвестный тип геометрии GeoJSON.');
  catalogCoordinates(geometry.coordinates,catalogCoordDepth[geometry.type]);
  return {type:geometry.type,coordinates:geometry.coordinates};
}
function catalogPublicFeature(raw, kind) {
  if(raw?.type!=='Feature' || !Object.hasOwn(raw,'geometry')) catalogBad('Каждая запись должна иметь тип Feature и поле geometry.');
  const props=raw.properties;
  if(props!==null && (typeof props!=='object' || Array.isArray(props))) catalogBad('Неверные атрибуты объекта GeoJSON.');
  const cad=props?.cadnumber ?? null;
  if(cad!==null && (typeof cad!=='string' || !cadastral.test(cad))) catalogBad('Неверный формат кадастрового номера.');
  const properties={cadnumber:cad};
  if(kind==='ksio') {
    const act=props?.shortNameKsio ?? null;
    if(act!==null && (typeof act!=='string' || act.length>100 || /[\u0000-\u001f\u007f<>]/.test(act)))
      catalogBad('Некорректный идентификатор КСИО.');
    properties.shortNameKsio=act?.trim() || null;
  }
  // Rebuild every object, including GeometryCollection, so foreign members never become public.
  return {type:'Feature',properties,geometry:catalogGeometry(raw.geometry)};
}
function catalogDescriptor(row) {
  return {id:row.id,kind:row.kind,parts:row.parts,features:row.features,createdAt:row.published_at};
}
async function catalogCurrent(db) {
  const {results}=await db.prepare(`SELECT v.* FROM dgp_catalog_heads h
    JOIN dgp_catalog_versions v ON v.id=h.version_id WHERE v.published_at IS NOT NULL`).all();
  const catalogs={ksio:null,parcels:null};
  for(const row of results) catalogs[row.kind]=catalogDescriptor(row);
  return {catalogs};
}
async function catalogBegin(req, db, kind) {
  const {value}=await catalogReadJson(req,1024);
  if(!exactKeys(value,['id','base']) || typeof value.id!=='string' || !uuidV4.test(value.id) ||
      !(value.base===null || (typeof value.base==='string' && uuidV4.test(value.base)))) catalogBad('Некорректный идентификатор версии.');
  const created=await db.prepare(`INSERT INTO dgp_catalog_versions(id,kind,base_id,created_at)
    SELECT ?,?,?,? WHERE (SELECT version_id FROM dgp_catalog_heads WHERE kind=?) IS ?
    ON CONFLICT(id) DO NOTHING`).bind(value.id,kind,value.base,new Date().toISOString(),kind,value.base).run();
  if(!created.meta.changes) {
    const prev=await db.prepare('SELECT kind,base_id FROM dgp_catalog_versions WHERE id=?').bind(value.id).first();
    if(!prev || prev.kind!==kind || prev.base_id!==value.base) throw new ApiError(409,'Другая версия уже опубликована. Обновите справочник.');
  }
  return {id:value.id};
}
async function catalogStaging(db, kind, id) {
  const item=await db.prepare('SELECT * FROM dgp_catalog_versions WHERE id=? AND kind=?').bind(id,kind).first();
  if(!item) throw new ApiError(404,'Загрузка не найдена.');
  return item;
}
async function catalogWritePart(req,env,db,kind,id,part) {
  const version=await catalogStaging(db,kind,id);
  const {value,bytes}=await catalogReadJson(req,catalogSingleFeatureBytes);
  if(value?.type!=='FeatureCollection' || !Array.isArray(value.features) || !value.features.length)
    catalogBad('Непустая часть FeatureCollection обязательна.');
  if(value.features.length>5000 || (bytes>catalogChunkBytes && value.features.length!==1))
    throw new ApiError(413,'Разделите GeoJSON на части меньшего размера.');
  const features=value.features.map(f=>catalogPublicFeature(f,kind));
  const rows=features.map(({properties:p})=>kind==='ksio'?[p.cadnumber,p.shortNameKsio]:[p.cadnumber]);
  const index=JSON.stringify(rows);
  if(new TextEncoder().encode(index).length>catalogIndexBytes) throw new ApiError(413,'Разделите индекс на части меньшего размера.');
  const text=JSON.stringify({type:'FeatureCollection',features});
  const digest=await hash(text);
  const lookup=()=>db.prepare('SELECT hash FROM dgp_catalog_parts WHERE version_id=? AND part=?').bind(id,part).first();
  const existing=await lookup();
  const same=()=>({part,features:features.length});
  if(existing?.hash===digest) return same();
  if(existing || version.published_at) throw new ApiError(409,'В этой позиции уже сохранены другие данные или версия опубликована.');
  const key=catalogKey(id,part,digest);
  await env.BUCKET.put(key,text,{httpMetadata:{contentType:'application/geo+json; charset=utf-8'}});
  const stored=await db.prepare(`INSERT INTO dgp_catalog_parts(version_id,part,hash,features,named,index_rows)
    SELECT ?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM dgp_catalog_versions WHERE id=? AND published_at IS NULL)
    ON CONFLICT(version_id,part) DO NOTHING`).bind(id,part,digest,rows.length,rows.filter(r=>r[0]!==null).length,index,id).run();
  if(!stored.meta.changes && (await lookup())?.hash!==digest) {
    await env.BUCKET.delete(key);
    throw new ApiError(409,'Часть уже занята или версия опубликована.');
  }
  return same();
}
async function catalogPublish(req,db,kind,id) {
  const {value}=await catalogReadJson(req,256);
  if(!exactKeys(value,['parts']) || !Number.isInteger(value.parts) || value.parts<1 || value.parts>catalogPartLimit)
    catalogBad('Некорректное количество частей.');
  const n=value.parts, version=await catalogStaging(db,kind,id);
  if(version.published_at) {
    if(version.parts!==n) throw new ApiError(409,'У опубликованной версии другое количество частей.');
    return catalogDescriptor(version);
  }
  // Both statements commit together. The predicate tests completeness AND current head in the same write.
  // Concurrent uploads built on a superseded head cannot replace it.
  const [head]=await db.batch([
    db.prepare(`INSERT INTO dgp_catalog_heads(kind,version_id)
      SELECT v.kind,v.id FROM dgp_catalog_versions v WHERE v.id=? AND v.kind=? AND v.published_at IS NULL
      AND v.base_id IS (SELECT version_id FROM dgp_catalog_heads WHERE kind=v.kind)
      AND EXISTS(SELECT 1 FROM dgp_catalog_parts p WHERE p.version_id=v.id GROUP BY p.version_id
        HAVING COUNT(*)=? AND MAX(p.part)=? AND MIN(p.part)=0 AND SUM(p.named)>0)
      ON CONFLICT(kind) DO UPDATE SET version_id=excluded.version_id`).bind(id,kind,n,n-1),
    db.prepare(`UPDATE dgp_catalog_versions SET published_at=?,parts=?,
      features=(SELECT SUM(p.features) FROM dgp_catalog_parts p WHERE p.version_id=?)
      WHERE id=? AND published_at IS NULL AND (SELECT version_id FROM dgp_catalog_heads WHERE kind=?)=?`)
      .bind(new Date().toISOString(),n,id,id,kind,id)
  ]);
  const final=await catalogStaging(db,kind,id);
  if(!head.meta.changes && !final.published_at) {
    throw new ApiError(409,'Проверьте полноту частей, наличие кадастровых номеров и актуальность исходной версии. Действующий справочник сохранён.');
  }
  return catalogDescriptor(final);
}
async function catalogReadIndex(db,id,url) {
  const raw=url.searchParams.get('from')??'0';
  if(!/^\d{1,4}$/.test(raw) || +raw>=catalogPartLimit) catalogBad('Неверный номер части.');
  // Group small per-part indexes to limit round trips on city-wide files.
  // Read only sizes first so unusually long source identifiers cannot inflate a response above the cap.
  const sizes=(await db.prepare(`SELECT part,length(CAST(index_rows AS BLOB)) AS bytes FROM dgp_catalog_parts
    WHERE version_id=? AND part>=? ORDER BY part LIMIT 33`).bind(id,+raw).all()).results;
  if(!sizes.length) return {parts:[],next:null};
  let used=0, end=0;
  while(end<Math.min(32,sizes.length) && (!end || used+sizes[end].bytes<=catalogIndexBytes)) {
    used+=sizes[end++].bytes;
  }
  const {results}=await db.prepare(`SELECT part,index_rows FROM dgp_catalog_parts
    WHERE version_id=? AND part BETWEEN ? AND ? ORDER BY part`).bind(id,sizes[0].part,sizes[end-1].part).all();
  return {parts:results.map(row=>({part:row.part,rows:JSON.parse(row.index_rows)})),next:sizes[end]?.part??null};
}
async function handleCatalog(request,env,db,url,origin) {
  if(url.pathname==='/api/catalogs' && request.method==='GET') return send(await catalogCurrent(db),200,origin);
  const paths=url.pathname.split('/').slice(3);
  const [kind,branch,id,action,arg]=paths;
  if(!['ksio','parcels'].includes(kind)) throw new ApiError(404,'Справочник не найден.');
  if(branch==='uploads' && ['POST','PUT'].includes(request.method)) {
    await requireCatalogAdmin(request,env);
    if(!env.BUCKET) throw new ApiError(503,'Хранилище справочников временно недоступно.');
    if(paths.length===2 && request.method==='POST') return send(await catalogBegin(request,db,kind),200,origin);
    if(typeof id!=='string' || !uuidV4.test(id)) catalogBad('Некорректная версия загрузки.');
    if(action==='parts' && paths.length===5 && /^\d{1,4}$/.test(arg) && +arg<catalogPartLimit && request.method==='PUT')
      return send(await catalogWritePart(request,env,db,kind,id,+arg),200,origin);
    if(action==='complete' && paths.length===4 && request.method==='POST') return send(await catalogPublish(request,db,kind,id),200,origin);
  }
  if(request.method!=='GET' || typeof branch!=='string' || !uuidV4.test(branch)) throw new ApiError(404,'Версия справочника не найдена.');
  const version=await db.prepare('SELECT parts FROM dgp_catalog_versions WHERE id=? AND kind=? AND published_at IS NOT NULL').bind(branch,kind).first();
  if(!version) throw new ApiError(404,'Публичная версия справочника не найдена.');
  if(id==='indices' && paths.length===3) return send(await catalogReadIndex(db,branch,url),200,origin);
  if(id==='geometry' && paths.length===4 && /^\d{1,4}$/.test(action) && +action<version.parts) {
    const part=await db.prepare('SELECT hash FROM dgp_catalog_parts WHERE version_id=? AND part=?').bind(branch,+action).first();
    if(!part) throw new ApiError(404,'Часть не найдена.');
    const data=await env.BUCKET.get(catalogKey(branch,+action,part.hash));
    if(!data) throw new ApiError(503,'Не удалось получить геометрию справочника.');
    const headers=new Headers(send(null,200,origin).headers);
    headers.set('Content-Type','application/geo+json; charset=utf-8');
    headers.set('Cache-Control','public, max-age=31536000, immutable');
    return new Response(data.body,{headers});
  }
  throw new ApiError(404,'Ресурс справочника не найден.');
}

// Only a reviewed, published manifest grants public access to a stored document.
const materialFileLimit = 32 * 1024 * 1024;
const materialSetLimit = 128 * 1024 * 1024;
const materialHashPattern = /^[a-f0-9]{64}$/;
function materialScheme(value) {
  if(typeof value !== 'string' || value !== value.trim() || !value ||
     value.length>180 || /[\x00-\x1f\x7f]/u.test(value)) throw new ApiError(400,'Некорректный идентификатор КСИО.');
  return value;
}
function materialRow(f) {
  if (!f || !exactKeys(f,['path','sha','size','type']) || !materialHashPattern.test(f.sha) || !Number.isSafeInteger(f.size) ||
      f.size<1 || f.size>materialFileLimit || typeof f.path!=='string' || f.path.length>360 ||
      /[\\:\x00-\x1f\x7f]/.test(f.path) || f.path.split('/').some(s=>!s || s.trim()!==s || s.startsWith('.') || s.length>150) ||
      /(?:переписк|письм|паспорт|(?:^|[\s_/-])e-?mail|\.xlsx?\b|\.xlsm\b)/i.test(f.path) ||
      !((f.type==='pdf'&&/\.pdf$/i.test(f.path)) || (f.type==='txt'&&/\.txt$/i.test(f.path)))) {
    throw new ApiError(400,'В комплекте допустимы только технические PDF и TXT с корректными именами.');
  }
  return {path:f.path,sha:f.sha,size:f.size,type:f.type};
}
async function materialPayload(request) {
  if (Number(request.headers.get('Content-Length'))>materialFileLimit || !request.body) throw new ApiError(413,'Один файл может занимать до 32 МБ.');
  const reader=request.body.getReader(), chunks=[];
  let size=0;
  try {
    for(;;) {
      const part=await reader.read();if(part.done)break;
      size+=part.value.byteLength;
      if(size>materialFileLimit){await reader.cancel();throw new ApiError(413,'Один файл может занимать до 32 МБ.');}
      chunks.push(part.value);
    }
  } finally {reader.releaseLock();}
  if(!size)throw new ApiError(400,'Пустой файл.');
  if(chunks.length===1)return chunks[0];
  const bytes=new Uint8Array(size);
  let offset=0;
  for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
  return bytes;
}
function materialInspect(bytes,type) {
  if(type==='pdf'){
    if(new TextDecoder().decode(bytes.subarray(0,5))!=='%PDF-' || !new TextDecoder().decode(bytes.subarray(-1024)).includes('%%EOF')) {
      throw new ApiError(400,'Содержимое файла не похоже на PDF.');
    }
    const decoder=new TextDecoder('windows-1252');
    for(let i=0;i<bytes.length;i+=65536){
      const section=decoder.decode(bytes.subarray(Math.max(0,i-24),i+65536));
      if(/\/(?:JavaScript|JS|Launch|EmbeddedFile|RichMedia|Encrypt)\b/.test(section)) {
        throw new ApiError(400,'PDF содержит вложение, активное содержимое или защиту чтения.');
      }
    }
  } else {
    try {
      const decoder=new TextDecoder('utf-8',{fatal:true});
      for(let i=0;i<bytes.length;i+=65536){
        if(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(decoder.decode(bytes.subarray(i,i+65536),{stream:true})))throw Error();
      }
      decoder.decode();
    } catch {throw new ApiError(400,'TXT должен содержать обычный текст в UTF-8.');}
  }
}
function materialObject(f) {return 'dgp-ksio-documents/'+f.sha+'.'+f.type;}
async function handleSchemeMaterials(request,env) {
 const u=new URL(request.url),path=u.pathname, origin=request.headers.get('Origin');
 if(!path.startsWith('/api/materials/'))return null;
 if(!env.DB||!env.BUCKET)throw new ApiError(503,'Хранилище материалов КСИО временно недоступно.');
 const db=typeof env.DB.withSession==='function'?env.DB.withSession('first-primary'):env.DB;
 const file=/^\/api\/materials\/objects\/([a-f0-9]{64})\.(pdf|txt)$/.exec(path);
 if(request.method==='PUT' && file){
   await requireCatalogAdmin(request,env);
   const [,sha,type]=file,bytes=await materialPayload(request);
   materialInspect(bytes,type);
   const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
   if(digest!==sha)throw new ApiError(400,'Контрольная сумма файла не совпала.');
   await env.BUCKET.put(materialObject({sha,type}),bytes);
   return send({ok:true,size:bytes.byteLength},200,origin);
 }
 if(path==='/api/materials/sets' && request.method==='PUT') {
   await requireCatalogAdmin(request,env);
   const b=await parseBody(request);
   if(!exactKeys(b,['scheme','baseRevision','files','publicReview']) || b.publicReview!==true || !Number.isSafeInteger(b.baseRevision) ||
      b.baseRevision<0 || !Array.isArray(b.files) || !b.files.length || b.files.length>64)throw new ApiError(400,'Проверьте состав и подтверждение публикации.');
   const scheme=materialScheme(b.scheme),files=b.files.map(materialRow),seen=new Set(files.map(x=>x.path.toLowerCase()));
   if(seen.size!==files.length || files.reduce((s,f)=>s+f.size,0)>materialSetLimit)throw new ApiError(400,'Проверьте размер комплекта и повторяющиеся имена файлов.');
   for(let i=0;i<files.length;i+=5){
     const slice=files.slice(i,i+5), heads=await Promise.all(slice.map(f=>env.BUCKET.head(materialObject(f))));
     if(heads.some((h,j)=>!h||h.size!==slice[j].size))throw new ApiError(409,'Один из загруженных файлов недоступен. Повторите отправку комплекта.');
   }
   const date=new Date().toISOString(),json=JSON.stringify(files);
   const op=b.baseRevision===0
     ?db.prepare('INSERT INTO dgp_ksio_materials (scheme,revision,files,updated_at) VALUES (?,1,?,?) ON CONFLICT(scheme) DO NOTHING').bind(scheme,json,date)
     :db.prepare('UPDATE dgp_ksio_materials SET revision=revision+1,files=?,updated_at=? WHERE scheme=? AND revision=?').bind(json,date,scheme,b.baseRevision);
   if(!(await op.run()).meta.changes){
     const last=await db.prepare('SELECT revision,files FROM dgp_ksio_materials WHERE scheme=?').bind(scheme).first();
     if(last && last.revision===b.baseRevision+1 && last.files===json)return send({revision:last.revision},200,origin);
     throw new ApiError(409,'Комплект уже изменён. Откройте список материалов заново.');
   }
   return send({revision:b.baseRevision+1},200,origin);
 }
 const part=/^\/api\/materials\/files\/(\d{1,2})$/.exec(path);
 if(request.method==='GET' && (path==='/api/materials/sets'||part)) {
   const scheme=materialScheme(u.searchParams.get('scheme'));
   const record=await db.prepare('SELECT revision,files,updated_at FROM dgp_ksio_materials WHERE scheme=?').bind(scheme).first();
   if(!part) {
     const files=(record?JSON.parse(record.files):[]).map(({path,size,type})=>({path,size,type}));
     return send({scheme,revision:record?.revision||0,updatedAt:record?.updated_at||null,files},200,origin);
   }
   if(!record || String(record.revision)!==u.searchParams.get('revision'))throw new ApiError(409,'Состав комплекта изменился. Откройте материалы заново.');
   const f=JSON.parse(record.files)[Number(part[1])];
   if(!f)throw new ApiError(404,'Файл не найден.');
   const obj=await env.BUCKET.get(materialObject(f));
   if(!obj)throw new ApiError(503,'Файл временно недоступен.');
   const headers=send(null,200,origin).headers;
   headers.set('Content-Type','application/octet-stream');
   headers.set('Content-Disposition',"attachment; filename*=UTF-8''"+encodeURIComponent(f.path.split('/').pop()));
   return new Response(obj.body,{headers});
 }
 throw new ApiError(404,'Ресурс материалов не найден.');
}

// The public archive and the employee's private checkpoint commit in a single row update.
const workSnapshotBytes = 1700 * 1024;
const workStrings = new Set(('incoming object address applicant rso category cad resource kind basis actions act sheets border result note '+
  'number exampleId origin applicationDate branch archive base employee id route docNo docDate docAuthor registered '+
  'sourceReceived sourceRevision geoTitle parcelTitle _reviewKey _defaultBasis').split(' '));
const workNumbers = new Set(('received start saved checked end rejected docAt idAt matchRow parcelRow geoVersion parcelVersion rejectStage').split(' '));
const workOther = new Set(['issuedOnce','cads','stageLog','cadChecks','match','parcelMatch','sourceNumber']);
const workPlain = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const workInvalid = () => { throw new ApiError(400,'Рабочая копия содержит неподдерживаемые поля или значения.'); };
function workMatch(value) {
  if (value === null) return true;
  if (!workPlain(value) || typeof value.cad !== 'string') return false;
  return Object.entries(value).every(([k,v]) => {
    if (k==='names') return Array.isArray(v) && v.every(t=>typeof t==='string');
    if (k==='parts') return Array.isArray(v) && v.every(n=>Number.isSafeInteger(n)&&n>=0);
    return ['cad','act'].includes(k) && typeof v==='string';
  });
}
function workSnapshot(value, pub) {
  if (!workPlain(value) || Object.entries(value).some(([k,v])=> {
    if (workStrings.has(k)) return typeof v!=='string' && !(v===null && k==='sourceReceived');
    if (workNumbers.has(k)) return v!==null && (!Number.isSafeInteger(v) || v<0 || v>8640000000000);
    return !workOther.has(k);
  })) workInvalid();
  if (!Number.isSafeInteger(value.received) || !value.employee?.trim() || value.employee.length>90 ||
      !/^\d{1,15}$/.test(value.number) || !isDocumentDate(value.registered) ||
      !Array.isArray(value.cads) || value.cads.length>maxEvidence || !value.cads.every(s=>typeof s==='string' && s.length<=320) ||
      !Array.isArray(value.stageLog) || !value.stageLog.every(s=>exactKeys(s,['stage','at']) && [1,2,3].includes(s.stage) && Number.isSafeInteger(s.at)) ||
      (value.issuedOnce!==undefined&&typeof value.issuedOnce!=='boolean') ||
      (value.sourceNumber!=null && !(typeof value.sourceNumber==='string' || Number.isSafeInteger(value.sourceNumber))) ||
      (value.match!==undefined && !workMatch(value.match)) || (value.parcelMatch!==undefined && !workMatch(value.parcelMatch)) ||
      (value.cadChecks!==undefined && (!Array.isArray(value.cadChecks) || !value.cadChecks.every(c=>exactKeys(c,['cad','parcel','ksio','act']) &&
        typeof c.cad==='string' && typeof c.act==='string' && [true,false,null].includes(c.parcel) && [true,false,null].includes(c.ksio))))) workInvalid();
  const phase=value.rejected!=null?-1:value.end!=null?4:value.checked!=null?3:value.saved!=null?2:value.start!=null?1:0;
  if (phase!==pub.phase || (value.id||null)!==pub.caseNumber || (value.docNo||null)!==pub.documentNumber ||
      (value.docDate||null)!==pub.documentDate || new Date(value.received*1000).toISOString()!==pub.registeredAt ||
      ((phase===-1||phase===4)!==(pub.completedAt!==null)) ||
      (value.route && !workflows.has(value.route)) || (value.exampleId && !caseSources.has(value.exampleId))) workInvalid();
  return JSON.stringify(value);
}
async function workingStaff(request,env) {
  const who=await staffSession(request,env);
  if (!['Оператор',staffAdmin].includes(who.role)) throw new ApiError(403,'Продолжить проверку может назначенный сотрудник с правом работы.');
  return who;
}
function workSummary(row) {
  const check=JSON.parse(row.payload);
  return {id:row.id,version:row.work_version,open:!!row.work_open,phase:check.phase,number:row.number,
    caseNumber:check.caseNumber,title:row.title,resource:row.resource,updatedAt:row.updated_at};
}
const workColumns = "id, work_version, work_open, created_at, updated_at, payload, json_extract(work_snapshot,'$.number') AS number, json_extract(work_snapshot,'$.object') AS title, json_extract(work_snapshot,'$.resource') AS resource";
async function workList(db,who,query) {
  const cursor=query.get('cursor'),args=[staffKey(who.name)];
  let filter=' WHERE work_owner=? AND work_open=1';
  if(cursor){filter+=' AND (created_at,id)<(?,?)';args.push(...decodeCursor(cursor));}
  const {results}=await db.prepare('SELECT '+workColumns+' FROM dgp_checks'+filter+' ORDER BY created_at DESC,id DESC LIMIT 31').bind(...args).all();
  const rows=results.slice(0,30);
  return {items:rows.map(workSummary),nextCursor:results.length>rows.length?encodeCursor(rows.at(-1)):null};
}
async function writeWork(request,db,who,id) {
  const body=await parseBody(request,workSnapshotBytes);
  if (!workPlain(body) || !Number.isSafeInteger(body.base) || body.base<0 ||
      !uuidV4.test(body.writer) || !Number.isSafeInteger(body.sequence) || body.sequence<1) workInvalid();
  const projection=checkedPayload({revision:1,check:body.check}).payload;
  const snapshot=workSnapshot(body.snapshot,body.check);
  const target=staffKey(body.snapshot.employee),actor=staffKey(who.name),writer=actor+'|'+body.writer;
  const open=body.check.completedAt===null?1:0,stamp=new Date().toISOString();
  const ack=(version)=>({id,version,sequence:body.sequence});
  const mismatch=()=>{throw new ApiError(409,'На другом компьютере сохранены изменения. Откройте актуальную версию из архива.');};
  const query=db.prepare('SELECT work_owner,work_version,work_writer,work_sequence,work_open,edit_hash,revision,payload,work_snapshot FROM dgp_checks WHERE id=?').bind(id);
  const alreadySaved=row=>{
    if(row?.work_writer!==writer || row.work_sequence<body.sequence)return false;
    if(row.work_sequence===body.sequence && (row.work_snapshot!==snapshot || row.payload!==projection))mismatch();
    return true;
  };
  let row=await query.first();
  // Lost acknowledgements may arrive after an accepted transfer or after completion.
  if(alreadySaved(row))return ack(row.work_version);
  if(row?.work_owner && row.work_owner!==actor)throw new ApiError(404,'Проверка недоступна для этой учётной записи.');
  if(target!==actor){
    const targetRow=(await staffPublic(db)).staff.find(e=>staffKey(e.name)===target);
    if(body.check.phase!==0 || !targetRow || !['Оператор',staffAdmin].includes(targetRow.role))
      throw new ApiError(403,'Передать проверку можно при приёме заявки действующему оператору.');
  }
  if(!row?.work_owner){
    if(body.base!==0 || !/^[a-f0-9]{64}$/.test(body.proof||''))throw new ApiError(403,'Первая привязка требует исходного браузера проверки.');
    const proof=await hash(body.proof);
    if(!row){
      const insert=await db.prepare(`INSERT INTO dgp_checks
        (id,edit_hash,revision,created_at,updated_at,payload,work_owner,work_version,work_snapshot,work_writer,work_sequence,work_open)
        VALUES (?,?,1,?,?,?,?,1,?,?,?,?) ON CONFLICT(id) DO NOTHING`)
        .bind(id,proof,stamp,stamp,projection,target,snapshot,writer,body.sequence,open).run();
      if(insert.meta.changes)return ack(1);
      row=await query.first();
    }
    if(!row || row.edit_hash!==proof)throw new ApiError(403,'Исходный браузер не подтвердил право записи этой проверки.');
    if(!row.work_owner){
      if(JSON.parse(row.payload).completedAt)throw new ApiError(409,'Завершённая проверка не может быть перенесена в работу.');
      const claimed=await db.prepare(`UPDATE dgp_checks SET revision=revision+1,updated_at=?,payload=?,work_owner=?,work_version=1,
        work_snapshot=?,work_writer=?,work_sequence=?,work_open=? WHERE id=? AND edit_hash=? AND work_owner IS NULL AND json_extract(payload,'$.completedAt') IS NULL`)
        .bind(stamp,projection,target,snapshot,writer,body.sequence,open,id,proof).run();
      if(claimed.meta.changes)return ack(1);
      row=await query.first();
    }
    if(alreadySaved(row))return ack(row.work_version);
    if(row?.work_owner!==actor)mismatch();
  }
  if(!row.work_open || (row.work_writer===writer && row.work_sequence>=body.sequence) ||
     (row.work_version!==body.base && row.work_writer!==writer))mismatch();
  const success=await db.prepare(`UPDATE dgp_checks SET revision=revision+1,updated_at=?,payload=?,work_owner=?,
    work_version=work_version+1,work_snapshot=?,work_writer=?,work_sequence=?,work_open=?
    WHERE id=? AND work_owner=? AND work_open=1 AND work_version=?`)
    .bind(stamp,projection,target,snapshot,writer,body.sequence,open,id,actor,row.work_version).run();
  if(success.meta.changes)return ack(row.work_version+1);
  const latest=await query.first();
  if(alreadySaved(latest))return ack(latest.work_version);
  mismatch();
}
async function workCases(request,env,db,url,origin){
  const who=await workingStaff(request,env);
  if(url.pathname==='/api/workcases' && request.method==='GET')return send(await workList(db,who,url.searchParams),200,origin);
  const parts=url.pathname.split('/'),id=parts[3];
  if(parts.length!==4 || !uuidV4.test(id))throw new ApiError(404,'Проверка не найдена.');
  if(request.method==='PUT')return send(await writeWork(request,db,who,id),200,origin);
  if(request.method==='GET'){
    const summary=url.searchParams.get('summary')==='1';
    const row=await db.prepare('SELECT '+workColumns+(summary?'':',work_snapshot')+' FROM dgp_checks WHERE id=? AND work_owner=?')
      .bind(id,staffKey(who.name)).first();
    if(!row)throw new ApiError(404,'Личная рабочая копия для этой учётной записи отсутствует.');
    const info=workSummary(row);
    return send(summary?info:{...info,check:JSON.parse(row.payload),snapshot:JSON.parse(row.work_snapshot)},200,origin);
  }
  throw new ApiError(405,'Метод не поддерживается.');
}

async function handle(request, env) {
  const url = new URL(request.url);
  const origin = request.headers.get("Origin");
  if (origin && origin !== pagesOrigin && origin !== url.origin) throw new ApiError(403, "Этот источник не может обращаться к архиву.");
  if (request.method === "OPTIONS") return send(null, 204, origin);
  const materialsResponse=await handleSchemeMaterials(request,env); if(materialsResponse)return materialsResponse;
  if (url.pathname==='/staff/login'||url.pathname==='/api/staff'||url.pathname.startsWith('/api/staff/'))
    return staffRoutes(request,env,url,origin);
  if (url.pathname === "/" && request.method === "GET") return send({service: "Общий архив ИС ИЦМ", application: pagesOrigin + "/dgp/"}, 200, origin);
  if (!env.DB) throw new ApiError(503, "Хранилище временно недоступно.");
  // A read immediately following another browser's successful write must use the primary.
  const db = typeof env.DB.withSession === "function" ? env.DB.withSession("first-primary") : env.DB;
  if (url.pathname === "/api/catalogs" || url.pathname.startsWith("/api/catalogs/"))
    return handleCatalog(request,env,db,url,origin);
  if (url.pathname === "/api/health" && request.method === "GET") {
    await db.prepare("SELECT id FROM dgp_checks LIMIT 1").first();
    return send({status: "ok"}, 200, origin);
  }
  if (url.pathname==="/api/workcases" || url.pathname.startsWith("/api/workcases/")) return workCases(request,env,db,url,origin);
  if (url.pathname === "/api/checks" && request.method === "GET") return send(await listChecks(db, url.searchParams), 200, origin);
  const match = /^\/api\/checks\/([^/]+)$/.exec(url.pathname);
  if (!match || !uuidV4.test(match[1])) throw new ApiError(404, "Запись не найдена.");
  const id = match[1];
  if (request.method === "GET") {
    const row = await db.prepare(selectPublic + " WHERE id=?").bind(id).first();
    if (!row) throw new ApiError(404, "Проверка отсутствует.");
    return send(publicRow(row), 200, origin);
  }
  if (request.method === "PUT") {
    const owner = await ownerHash(request);
    const result = await saveRecord(db, id, owner, checkedPayload(await parseBody(request)), request);
    return send(result.body, result.status, origin);
  }
  if (request.method === "DELETE") {
    const owner = await ownerHash(request);
    const deletion = await db.prepare("DELETE FROM dgp_checks WHERE id=? AND edit_hash=? AND work_owner IS NULL").bind(id, owner).run();
    if (!deletion.meta.changes && await findRow(db, id)) throw new ApiError(403, "Этот ключ не позволяет удалить проверку.");
    return send(null, 204, origin);
  }
  throw new ApiError(405, "Метод не поддерживается.");
}

export default {
  async fetch(request, env) {
    try {
      return await handle(request, env);
    } catch (error) {
      const known = error instanceof ApiError;
      return send({error: known ? error.message : "Общий архив временно недоступен.", ...(known ? error.extra : {})},
        known ? error.status : 503, request.headers.get("Origin"));
    }
  },
};
