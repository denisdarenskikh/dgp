const pagesOrigin = "https://denisdarenskikh.github.io";
const maxPayloadBytes = 96 * 1024;
const maxEvidence = 1000;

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
const staffOwnerName = 'Администратор системы';
const previousStaffOwnerName = 'Администратор проекта';
const staffRoleSet = new Set([staffAdmin,'Оператор','Наблюдатель']);
const validEmail = /^[^\s@]{1,120}@[^\s@.]+(?:\.[^\s@.]+)+$/u;
const staffKey = name => name.trim().replace(/\s+/gu,' ').toLocaleLowerCase('ru-RU').normalize('NFC');
const staffDb = env => typeof env.DB.withSession === 'function' ? env.DB.withSession('first-primary') : env.DB;
const roleAccounts = new Map([
  ['dit-admin', {role:staffAdmin, secret:'DGP_ADMIN_PASSWORD'}],
  ['operator', {role:'Оператор', secret:'DGP_OPERATOR_PASSWORD'}],
  ['observer', {role:'Наблюдатель', secret:'DGP_OBSERVER_PASSWORD'}]
]);
function roleIdentity(login, employee) {
  const account=roleAccounts.get(login);
  if (!account || !employee) return null;
  if (employee.role===account.role) return {login,name:employee.name,role:account.role};
  // The shared operator credential retains its own permissions when the employee changes role.
  return login==='operator'?{login,name:'Оператор · общий вход',role:account.role}:null;
}
function staffSecret() {
  return Array.from(crypto.getRandomValues(new Uint8Array(32)), byte => byte.toString(16).padStart(2,'0')).join('');
}
function staffAuthToken(request) {
  return /^Bearer ([0-9a-f]{64})$/.exec(request.headers.get('Authorization') || '')?.[1] || null;
}
const staffReadyByDatabase=new WeakMap();
async function prepareStaffDirectory(env,db) {
  let ready=staffReadyByDatabase.get(env.DB);
  if (!ready) {
    ready=initializeStaffDirectory(db);
    staffReadyByDatabase.set(env.DB,ready);
    ready.catch(()=>staffReadyByDatabase.delete(env.DB));
  }
  await ready;
}
async function applyStaffInitialization(db,version,statements) {
  const initialized=()=>db.prepare('SELECT version FROM dgp_staff_initializations WHERE version=?').bind(version).first();
  if (await initialized()) return;
  try {
    // Both the version marker and the directory changes commit in the same D1 transaction.
    await db.batch([db.prepare('INSERT INTO dgp_staff_initializations(version) VALUES(?)').bind(version),...statements]);
  } catch (error) {
    if (!(await initialized())) throw error;
  }
}
async function initializeStaffDirectory(db) {
  const operator='Моисеев Дмитрий Павлович', oldOperator='Оператор реестра', observer='Наблюдатель';
  const seeds=[['Гордеев Сергей Игоревич','Оператор'],['Волошина Алена Евгеньевна','Наблюдатель'],['Хасанов Михаил Александрович','Оператор']];
  const addLogin=(name,role,login,owner)=>db.prepare(`INSERT INTO dgp_staff_roles(name_key,name,role,owner,role_login)
    SELECT ?,?,?,?,? WHERE NOT EXISTS(SELECT 1 FROM dgp_staff_roles WHERE role_login=?)
    ON CONFLICT(name_key) DO UPDATE SET role=excluded.role,owner=excluded.owner,role_login=excluded.role_login`)
    .bind(staffKey(name),name,role,owner,login,login);
  await applyStaffInitialization(db,1,[
      addLogin(previousStaffOwnerName,staffAdmin,'dit-admin',1),
      db.prepare(`UPDATE dgp_staff_roles SET role_login='operator',name=?,role='Оператор'
        WHERE name_key=? AND NOT EXISTS(SELECT 1 FROM dgp_staff_roles WHERE name_key=?)`)
        .bind(operator,staffKey(oldOperator),staffKey(operator)),
      addLogin(operator,'Оператор','operator',0),
      addLogin(observer,'Наблюдатель','observer',0),
      ...seeds.map(([name,role])=>db.prepare('INSERT OR IGNORE INTO dgp_staff_roles(name_key,name,role) VALUES(?,?,?)').bind(staffKey(name),name,role)),
      db.prepare(`INSERT INTO dgp_staff_names(name_key,employee_id,label) SELECT name_key,name_key,name
        FROM dgp_staff_roles WHERE name_key<>?`).bind(staffKey(oldOperator)),
      ...[oldOperator,operator].map(name=>db.prepare(`INSERT OR IGNORE INTO dgp_staff_names(name_key,employee_id,label)
        SELECT ?,name_key,? FROM dgp_staff_roles WHERE role_login='operator'`).bind(staffKey(name),name))
  ]);
  await applyStaffInitialization(db,2,[
    ...[previousStaffOwnerName,staffOwnerName].map(name=>db.prepare(`INSERT INTO dgp_staff_names(name_key,employee_id,label)
      SELECT ?,name_key,? FROM dgp_staff_roles WHERE role_login='dit-admin'
      ON CONFLICT(name_key) DO UPDATE SET label=excluded.label,
        employee_id=CASE WHEN employee_id=excluded.employee_id THEN employee_id ELSE NULL END`).bind(staffKey(name),name)),
    db.prepare(`UPDATE dgp_staff_roles SET name=?,version=version+1 WHERE role_login='dit-admin' AND name<>?`)
      .bind(staffOwnerName,staffOwnerName),
    db.prepare('UPDATE dgp_staff_roles SET replacement=?,version=version+1 WHERE replacement=?')
      .bind(staffOwnerName,previousStaffOwnerName)
  ]);
}
async function staffSession(request, env) {
  const token=staffAuthToken(request);
  if (!token) throw new ApiError(401,'Введите логин и пароль для входа в ИС ИЦМ.');
  const db=staffDb(env);
  await prepareStaffDirectory(env,db);
  const row=await db.prepare(`SELECT s.name, s.role, s.role_login AS login
    FROM dgp_staff_logins a JOIN dgp_staff_roles s ON a.subject=('role/v1/' || s.role_login)
    WHERE a.digest=? AND a.purpose='session' AND a.expires>?`).bind(await hash(token), Date.now()).first();
  const who=roleIdentity(row?.login,row);
  if (!who) throw new ApiError(401,'Сеанс истёк. Войдите снова.');
  return who;
}
async function requireCatalogAdmin(request, env) {
  const who=await staffSession(request,env);
  if (who.role!==staffAdmin) throw new ApiError(403,'Для этого действия нужна роль «Администратор».');
  return who;
}
async function staffBody(request) {
  const parsed=await parseBody(request,8192);
  if (!parsed || typeof parsed!=='object' || Array.isArray(parsed)) throw new ApiError(400,'Некорректные данные.');
  return parsed;
}
async function staffLogin(request, env, db) {
  const {login,password}=await staffBody(request);
  if (typeof login!=='string'||login.length>90||typeof password!=='string'||!password||password.length>512)
    throw new ApiError(401,'Неверный логин или пароль.');
  const now=Date.now(), interval=5*60*1000, bucket=Math.floor(now/interval);
  const network=await hash('staff-login/'+bucket+'/'+(request.headers.get('CF-Connecting-IP')||'unknown'));
  const [,limit]=await db.batch([
    db.prepare('DELETE FROM dgp_login_attempts WHERE expires<=?').bind(now),
    db.prepare(`INSERT INTO dgp_login_attempts(network_bucket,expires,attempts) VALUES(?,?,1)
      ON CONFLICT(network_bucket) DO UPDATE SET attempts=MIN(attempts+1,31) RETURNING attempts`)
      .bind(network,(bucket+1)*interval)
  ]);
  if (limit.results[0].attempts>30) throw new ApiError(429,'Слишком много попыток входа. Повторите через пять минут.');
  const id=login.trim().toLowerCase(), account=roleAccounts.get(id);
  const secret=account && env[account.secret];
  if (account && !secret) throw new ApiError(503,'Вход для этой роли временно недоступен.');
  const encoder=new TextEncoder();
  const [submitted,expected]=await Promise.all([password,secret||'invalid-user'].map(value=>
    crypto.subtle.digest('SHA-256',encoder.encode(value))));
  const match=crypto.subtle.timingSafeEqual(submitted,expected);
  if (!match||!account) throw new ApiError(401,'Неверный логин или пароль.');
  await prepareStaffDirectory(env,db);
  const row=await db.prepare('SELECT name,role FROM dgp_staff_roles WHERE role_login=?').bind(id).first();
  const who=roleIdentity(id,row);
  if (!who) throw new ApiError(503,'Профиль роли временно недоступен.');
  const token=staffSecret(), expires=now+8*60*60*1000;
  await db.batch([
    db.prepare('UPDATE dgp_login_attempts SET attempts=MAX(0,attempts-1) WHERE network_bucket=?').bind(network),
    db.prepare('DELETE FROM dgp_staff_logins WHERE expires<=?').bind(now),
    db.prepare("INSERT INTO dgp_staff_logins(digest,subject,purpose,expires) VALUES(?,?,'session',?)")
      .bind(await hash(token),'role/v1/'+id,expires)
  ]);
  return {...who,token,expires};
}
async function staffPublic(db,showEmail=false) {
  const result=await db.prepare(`SELECT r.name,r.role,r.owner,r.version,r.replacement,r.role_login AS roleLogin,
    r.role_login IS NOT NULL AS linked, ${showEmail?'r.contact_email AS email,':''}
    (SELECT json_group_array(n.label) FROM dgp_staff_names n
       WHERE n.employee_id=r.name_key AND n.label<>r.name) AS aliases
    FROM dgp_staff_roles r WHERE r.name_key<>'оператор реестра' OR r.role_login='operator' ORDER BY r.name_key`).all();
  return {staff:result.results.map(({aliases,...entry})=>({...entry,previousNames:JSON.parse(aliases)}))};
}
function staffName(value) {
  return typeof value==='string'?value.trim().replace(/\s+/gu,' ').normalize('NFC'):'';
}
function validStaffName(name) {
  return name.length>=2&&name.length<=90&&/^[\p{L}\p{M}][\p{L}\p{M}\p{N}\s.'’()\-]*$/u.test(name);
}
async function updateStaff(request, db) {
  const v=await staffBody(request), name=staffName(v.name), key=staffKey(name);
  const previous=staffName(v.previousName??v.originalName??v.name);
  const email=v.email===undefined?undefined:typeof v.email==='string'?v.email.trim():null;
  if (!validStaffName(name)||!validStaffName(previous)||!staffRoleSet.has(v.role)||
      !Number.isSafeInteger(v.expected)||v.expected<0||
      (email!==undefined&&(email===null||email.length>254||email!==''&&!validEmail.test(email))))
    throw new ApiError(400,'Проверьте ФИО, электронную почту и роль.');
  const current=await db.prepare(`SELECT r.* FROM dgp_staff_names n
    JOIN dgp_staff_roles r ON r.name_key=n.employee_id WHERE n.name_key=?`).bind(staffKey(previous)).first();
  if ((current?.version||0)!==v.expected || (!current && staffKey(previous)!==key))
    throw new ApiError(409,'Запись изменилась. Обновите справочник сотрудников.');
  if (current?.owner && (name!==staffOwnerName||v.role!==staffAdmin))
    throw new ApiError(409,'Для учётной записи администратора системы закреплены имя и роль.');
  if (current?.role_login && current.role_login!=='operator' && roleAccounts.get(current.role_login)?.role!==v.role)
    throw new ApiError(409,'Роль закреплена за этим логином.');
  const alias=await db.prepare('SELECT employee_id FROM dgp_staff_names WHERE name_key=?').bind(key).first();
  if (alias && alias.employee_id!==current?.name_key) throw new ApiError(409,'Такое ФИО уже используется в справочнике.');
  let replacement=staffName(v.replacement)||null;
  if (replacement && (!validStaffName(replacement)||staffKey(replacement)===key))
    throw new ApiError(400,'Выберите другого оператора для открытых дел.');
  if (replacement) {
    const next=await db.prepare(`SELECT r.name,r.role,r.name_key FROM dgp_staff_names n JOIN dgp_staff_roles r ON r.name_key=n.employee_id
      WHERE n.name_key=?`).bind(staffKey(replacement)).first();
    if (!next||next.name_key===current?.name_key||!['Оператор',staffAdmin].includes(next.role)) throw new ApiError(400,'Выберите другого действующего оператора.');
    replacement=next.name;
  }
  const id=current?.name_key||key, contact=email===undefined?(current?.contact_email||null):(email||null);
  const save=current?db.prepare(`UPDATE dgp_staff_roles SET name=?,role=?,contact_email=?,replacement=?,version=version+1
    WHERE name_key=? AND version=?`).bind(name,v.role,contact,replacement,id,v.expected)
    :db.prepare('INSERT INTO dgp_staff_roles(name_key,name,role,contact_email,replacement) VALUES(?,?,?,?,?)')
      .bind(id,name,v.role,contact,replacement);
  try {
    const [changed]=await db.batch([save,
      db.prepare(`INSERT INTO dgp_staff_names(name_key,employee_id,label) SELECT ?,?,? WHERE changes()=1
        ON CONFLICT(name_key) DO UPDATE SET label=excluded.label,
          employee_id=CASE WHEN employee_id=excluded.employee_id THEN employee_id ELSE NULL END`).bind(key,id,name)
    ]);
    if (!changed.meta.changes) throw new ApiError(409,'Запись изменилась. Обновите справочник сотрудников.');
  } catch (error) {
    if (/constraint/i.test(error.message)) throw new ApiError(409,'ФИО уже используется. Обновите справочник сотрудников.');
    throw error;
  }
  return staffPublic(db,true);
}
async function staffRoutes(request, env, url, origin) {
  if (!env.DB) throw new ApiError(503,'Справочник сотрудников временно недоступен.');
  const db=staffDb(env), path=url.pathname;
  if (path==='/api/staff/login' && request.method==='POST') return send(await staffLogin(request,env,db),200,origin);
  if (path==='/api/staff/session' && request.method==='GET') {
    const {name,role,login}=await staffSession(request,env);return send({name,role,login},200,origin);
  }
  if (path==='/api/staff/logout' && request.method==='POST') {
    const token=staffAuthToken(request);if(token)await db.prepare('DELETE FROM dgp_staff_logins WHERE digest=?').bind(await hash(token)).run();
    return send({ok:true},200,origin);
  }
  if (path==='/api/staff' && request.method==='GET') {
    const who=await staffSession(request,env);return send(await staffPublic(db,who.role===staffAdmin),200,origin);
  }
  if (path==='/api/staff' && request.method==='PUT') {
    await requireCatalogAdmin(request,env);return send(await updateStaff(request,db),200,origin);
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
  if(request.method==='GET') await staffSession(request,env);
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
    headers.set('Cache-Control','private, no-store');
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
 if(request.method==='GET') await staffSession(request,env);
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
  'serviceNumber packageId sourceReceived sourceRevision geoTitle parcelTitle _reviewKey _defaultBasis').split(' '));
const workNumbers = new Set(('received start saved checked end rejected docAt idAt matchRow parcelRow geoVersion parcelVersion rejectStage').split(' '));
const workOther = new Set(['issuedOnce','cads','stageLog','cadChecks','match','parcelMatch','sourceNumber']);
const workPlain = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const workInvalid = () => { throw new ApiError(400,'Карточка проверки содержит неподдерживаемые поля или значения.'); };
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
  if ((value.packageId && !/^[a-f0-9]{64}$/.test(value.packageId)) || (value.serviceNumber && value.serviceNumber.length>320) || !Number.isSafeInteger(value.received) || typeof value.employee!=='string' || value.employee.length>90 ||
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
function sameSnapshotField(a,b) {
  if(a===b)return true;
  if(!a || !b || typeof a!=='object' || typeof b!=='object' || Array.isArray(a)!==Array.isArray(b))return false;
  return Object.keys(a).length===Object.keys(b).length &&
    Object.keys(a).every(k=>Object.hasOwn(b,k) && sameSnapshotField(a[k],b[k]));
}
const caseMaterialFields=new Set(['packageId','serviceNumber','applicationDate']);
function sameClosedInspection(before,after) {
  const keys=new Set([...Object.keys(before),...Object.keys(after)]);
  return [...keys].every(k=>caseMaterialFields.has(k) || sameSnapshotField(before[k],after[k]));
}
async function validatePackageLink(db,bucket,who,previous,next) {
  if(previous?.serviceNumber && next.serviceNumber!==previous.serviceNumber && (next.packageId || previous.packageId))
    throw new ApiError(409,'Идентификатор mos.ru не соответствует текущей заявке.');
  if((previous?.packageId||'')===(next.packageId||''))return false;
  if(!next.packageId)throw new ApiError(409,'В карточке уже есть комплект файлов. Обновите карточку и повторите изменение.');
  if(previous?.applicationDate && previous.applicationDate!==next.applicationDate)
    throw new ApiError(409,'Дата текущей заявки уже сохранена.');
  const employee=previous?.employee || next.employee;
  if(employee){
    const key=staffKey(employee);
    const r=await db.prepare(`SELECT role FROM dgp_staff_roles WHERE name_key=?
      OR name_key=(SELECT employee_id FROM dgp_staff_names WHERE name_key=?)`).bind(key,key).first();
    if(r?.role!=='Оператор' && !(r?.role===staffAdmin && who.role===staffAdmin))
      throw new ApiError(403,'Для этой заявки нужны права назначенного сотрудника.');
  }
  if(!bucket)throw new ApiError(503,'Хранилище файлов заявок недоступно.');
  if(!await bucket.head(manifestKey(next.packageId)))throw new ApiError(409,'Сервер не нашёл загруженный комплект заявки.');
  return true;
}
// The originating browser keeps the write capability; the archive has read-only views.
async function saveInspection(request, db, bucket, who, id) {
  if (!['Оператор',staffAdmin].includes(who.role)) throw new ApiError(403,'Для сохранения нужна роль оператора или администратора.');
  const body=await parseBody(request,workSnapshotBytes);
  if (!workPlain(body) || !Number.isSafeInteger(body.base) || body.base<0 ||
      !uuidV4.test(body.writer) || !Number.isSafeInteger(body.sequence) || body.sequence<1 ||
      !/^[a-f0-9]{64}$/.test(body.proof||'')) workInvalid();
  const projection=checkedPayload({revision:1,check:body.check}).payload;
  const snapshot=workSnapshot(body.snapshot,body.check);
  const proof=await hash(body.proof), writer='device/'+body.writer;
  const ownerName=body.snapshot.employee || who.name;
  const owner=staffKey(ownerName===staffOwnerName?previousStaffOwnerName:ownerName), open=body.check.completedAt===null?1:0;
  const stamp=new Date().toISOString();
  const lookup=()=>db.prepare('SELECT revision,edit_hash,work_version,work_sequence,work_writer,work_owner,work_open,payload,work_snapshot FROM dgp_checks WHERE id=?').bind(id).first();
  const ack=version=>({id,version,sequence:body.sequence});
  const mismatch=()=>{throw new ApiError(409,'Версия проверки изменилась. Данные в этом браузере сохранены.');};
  function replay(row) {
    if (row?.work_writer!==writer || row.edit_hash!==proof || row.work_sequence<body.sequence) return false;
    if (row.work_sequence===body.sequence && (row.work_snapshot!==snapshot || row.payload!==projection)) mismatch();
    return true;
  }
  let row=await lookup();
  if (!row) {
    if (body.base!==0) mismatch();
    await validatePackageLink(db,bucket,who,null,body.snapshot);
    const insert=await db.prepare(`INSERT INTO dgp_checks
      (id,edit_hash,revision,created_at,updated_at,payload,work_owner,work_version,work_snapshot,work_writer,work_sequence,work_open)
      VALUES (?,?,1,?,?,?,?,1,?,?,?,?) ON CONFLICT(id) DO NOTHING`)
      .bind(id,proof,stamp,stamp,projection,owner,snapshot,writer,body.sequence,open).run();
    if (insert.meta.changes) return ack(1);
    row=await lookup();
  }
  if (replay(row)) return ack(row.work_version);
  // Earlier releases kept a token on the first device. A restored legacy case may
  // only have the already-registered writer and its version; accept that once.
  const legacyWriter=row?.work_writer && !row.work_writer.startsWith('device/') &&
    row.work_writer.endsWith('|'+body.writer) && row.work_version===body.base;
  if (!row || (row.edit_hash!==proof && !legacyWriter)) throw new ApiError(403,'Редактирование доступно в браузере этой проверки.');
  const legacy=!row.work_writer?.startsWith('device/');
  const storedCheck=JSON.parse(row.payload), closed=storedCheck.completedAt;
  const previous=row.work_snapshot?JSON.parse(row.work_snapshot):null;
  const changedPackage=await validatePackageLink(db,bucket,who,previous,body.snapshot);
  if (closed){
    if(!sameSnapshotField(storedCheck,body.check))mismatch();
    if(previous){
      if(!changedPackage || !sameClosedInspection(previous,body.snapshot))mismatch();
    }else if(!legacy)mismatch();
  }
  if(changedPackage && row.work_version!==body.base)mismatch();
  if ((row.work_writer!==writer && row.work_version!==body.base) ||
      (row.work_writer===writer && row.work_sequence>=body.sequence)) mismatch();
  const change=await db.prepare(`UPDATE dgp_checks SET edit_hash=?,revision=revision+1,updated_at=?,payload=?,work_owner=?,
    work_version=work_version+1,work_snapshot=?,work_writer=?,work_sequence=?,work_open=?
    WHERE id=? AND ((work_version=? AND revision=?) OR (edit_hash=? AND work_writer=? AND work_sequence<? AND work_open=1 AND ?=1))
    RETURNING work_version`)
    .bind(proof,stamp,projection,owner,snapshot,writer,body.sequence,open,id,row.work_version,row.revision,proof,writer,body.sequence,changedPackage?0:1).all();
  if (change.results.length) return ack(change.results[0].work_version);
  row=await lookup();
  if (replay(row)) return ack(row.work_version);
  mismatch();
}

function archivedResult(row) {
  const result=publicRow(row);
  if (!row.work_snapshot) return result;
  const snapshot=JSON.parse(row.work_snapshot);
  if(snapshot.packageId)result.materials={packageId:snapshot.packageId,serviceNumber:snapshot.serviceNumber||''};
  if(!result.check.completedAt && !result.check.documentNumber)return result;
  const fields=['incoming','serviceNumber','packageId','object','address','applicant','employee','rso','category','kind','basis',
    'actions','act','sheets','border','result','note','docAuthor','sourceRevision','geoTitle','parcelTitle','cads','cadChecks'];
  result.result=Object.fromEntries(fields.filter(key=>snapshot[key]!==undefined).map(key=>[key,snapshot[key]]));
  for (const key of ['employee','docAuthor']) {
    if (result.result[key]===previousStaffOwnerName) result.result[key]=staffOwnerName;
  }
  return result;
}

const packagePrefix = '/api/application-packages/';
const packageChunkSize = 4 * 1024 * 1024;
const packageMaxParts = 24;
const packageHex = /^[a-f0-9]{64}$/;
function chunkKey(id){return 'private-applications/chunks/'+id}
function manifestKey(id){return 'private-applications/packages/'+id+'.json'}
const examplePackageKey='private-applications/example-packages.json';
// Digests of the nine original version 8 ZIPs. Original files are private R2 objects. XML identifiers are supplied by the protected service.
const originalApplications=[
 {
  "exampleId": "archive-dr-03",
  "packageId": "ad6e73b1bfb440851b81737f2b9593b6e706f36d0b93cbb53edc565c9959ceab",
  "size": 16772218
 },
 {
  "exampleId": "archive-dr-04",
  "packageId": "e55eb9a74121b3123813f61661416faab5509205e2116060bb3d2d685df3ebf5",
  "size": 31917545
 },
 {
  "exampleId": "archive-ws-01",
  "packageId": "c4282de62f5ba64f60bf1d901499a11653099e83eb1a26f870811b519f38b569",
  "size": 2822593
 },
 {
  "exampleId": "archive-ws-02",
  "packageId": "4490c63e025d25021f2b1654538f20df48ea91bf177b394daf8b84256d0b3166",
  "size": 2067464
 },
 {
  "exampleId": "archive-ht-07",
  "packageId": "dc8ce7d41c62e26edfb1675df4ad796f72c5384924ba787f738428b461d9ced1",
  "size": 3767114
 },
 {
  "exampleId": "archive-ht-08",
  "packageId": "f7eb48914ae1c00af489ec1c450ab09d27b55658e91522cc4795274fb5c4207d",
  "size": 7699464
 },
 {
  "exampleId": "archive-ht-09",
  "packageId": "cd6ea04a588e62d842bc54ca683ba0b5ee649d268dfbe73ee262acad30e600b6",
  "size": 5086
 },
 {
  "exampleId": "archive-el-05",
  "packageId": "3a63ea46c33a2db581a1ef84f139879fcef44769d46a4016e43fafce1df06b63",
  "size": 33649642
 },
 {
  "exampleId": "archive-el-06",
  "packageId": "573a60d9b4b8dac4a813c54d2c8bea1448f65b5c77a69b6a22e89c5d7643989b",
  "size": 8965661
 }
];
function exampleServiceNumbers(env,sourceItems){
 let numbers;
 try{numbers=JSON.parse(env.DGP_EXAMPLE_SERVICE_NUMBERS||'{}')}catch{}
 const linked=new Map(sourceItems.map(item=>[item.exampleId,item]));
 return originalApplications.flatMap(({exampleId})=>{
  const active=linked.get(exampleId);
  if(active)return [active];
  const serviceNumber=numbers?.[exampleId];
  return typeof serviceNumber==='string' && serviceNumber.trim() && serviceNumber.length<=320
    ?[{exampleId,serviceNumber}]:[];
 });
}
async function applicationPackages(request,env,url,origin){
 const actor=await staffSession(request,env);
 if(!env.BUCKET)throw new ApiError(503,'Хранилище файлов заявок недоступно.');
 const route=url.pathname.slice(packagePrefix.length),bucket=env.BUCKET;
 const writer=actor.role==='Оператор'||actor.role===staffAdmin;
 if(request.method!=='GET'&&!writer)throw new ApiError(403,'Для загрузки нужна роль оператора или администратора.');
 if(route==='examples'){
  if(request.method==='GET'){
   const file=await bucket.get(examplePackageKey);
   const manifest=file?await file.json():{items:[]};
   manifest.items=exampleServiceNumbers(env,manifest.items);
   if(actor.role===staffAdmin)manifest.expected=originalApplications;
   return send(manifest,200,origin);
  }
  if(request.method==='PUT'){
   if(actor.role!==staffAdmin)throw new ApiError(403,'Комплекты примеров публикует администратор.');
   const {items}=await parseBody(request);
   if(!Array.isArray(items)||!items.length||items.length>50||new Set(items.map(x=>x?.exampleId)).size!==items.length ||
     !items.every(x=>x&&originalApplications.some(known=>known.exampleId===x.exampleId&&known.packageId===x.packageId)&&
      typeof x.serviceNumber==='string'&&x.serviceNumber.length<=320))
    throw new ApiError(400,'Проверьте состав комплектов.');
   for(const item of items)if(!await bucket.head(manifestKey(item.packageId)))throw new ApiError(409,'Один из комплектов не загружен.');
   for(let attempt=0;attempt<5;attempt++){
    const current=await bucket.get(examplePackageKey);
    const previous=current?(await current.json()).items:[];
    const merged=new Map(previous.map(v=>[v.exampleId,v]));
    for(const {exampleId,packageId,serviceNumber} of items)merged.set(exampleId,{exampleId,packageId,serviceNumber});
    const body=JSON.stringify({items:[...merged.values()].sort((a,b)=>a.exampleId.localeCompare(b.exampleId))});
    const onlyIf=current?{etagMatches:current.etag}:new Headers({'If-None-Match':'*'});
    if(await bucket.put(examplePackageKey,body,{onlyIf}))return send({count:merged.size},200,origin);
   }
   throw new ApiError(409,'Другой администратор обновляет комплекты. Повторите сохранение.');
  }
 }
 const match=/^(chunks|manifests|files)\/([a-f0-9]{64})$/.exec(route);
 if(!match)throw new ApiError(404,'Комплект заявки не найден.');
 const [,type,id]=match;
 if(type==='chunks'&&request.method==='PUT'){
  const size=Number(request.headers.get('Content-Length'));
  if(!Number.isInteger(size)||size<1||size>packageChunkSize||!request.body)throw new ApiError(413,'Неверный размер части ZIP.');
  const existing=await bucket.head(chunkKey(id));
  if(existing&&existing.size!==size)throw new ApiError(409,'Размер сохранённой части отличается.');
  if(!existing){
   // R2 validates the checksum as it writes, without buffering a complete package.
   await bucket.put(chunkKey(id),request.body,{sha256:id});
  }
  return send({size},200,origin);
 }
 if(type==='manifests'&&request.method==='PUT'){
  const {parts}=await parseBody(request,8192);
  if(!Array.isArray(parts)||!parts.length||parts.length>packageMaxParts ||
    !parts.every((v,i)=>v&&packageHex.test(v.hash)&&Number.isInteger(v.size)&&v.size>0&&v.size<=packageChunkSize&&(i===parts.length-1||v.size===packageChunkSize)))
   throw new ApiError(400,'Неверный состав ZIP.');
  const canonical=parts.map(p=>p.size+':'+p.hash).join('\n');
  if(await hash(canonical)!==id)throw new ApiError(400,'Идентификатор комплекта не совпадает с составом.');
  if(!await bucket.head(manifestKey(id))){
   for(const part of parts)if((await bucket.head(chunkKey(part.hash)))?.size!==part.size)throw new ApiError(409,'Часть пакета ещё не загружена.');
   await bucket.put(manifestKey(id),JSON.stringify(parts.map(({hash,size})=>({hash,size}))));
  }
  return send({packageId:id},200,origin);
 }
 if(type==='files'&&request.method==='GET'){
  const file=await bucket.get(manifestKey(id));
  if(!file)throw new ApiError(404,'Файлы заявки отсутствуют в хранилище.');
  const parts=await file.json();
  let index=0,reader;
  const stream=new ReadableStream({
   async pull(controller){
    for(;;){
     if(!reader){
      if(index===parts.length){controller.close();return;}
      const part=await bucket.get(chunkKey(parts[index++].hash));
      if(!part)throw Error('Не удалось получить часть файла.');
      reader=part.body.getReader();
     }
     const {value,done}=await reader.read();
     if(!done){controller.enqueue(value);return;}
     reader.releaseLock();reader=null;
    }
   },
   async cancel(reason){if(reader)await reader.cancel(reason)}
  });
  const headers=new Headers(send(null,200,origin).headers);
  headers.set('Content-Type','application/zip');headers.set('Content-Disposition','attachment; filename="application.zip"');
  headers.set('Content-Length',String(parts.reduce((s,p)=>s+p.size,0)));
  return new Response(stream,{headers});
 }
 throw new ApiError(405,'Метод для пакета заявки не поддерживается.');
}

async function handle(request, env) {
  const url = new URL(request.url);
  const origin = request.headers.get("Origin");
  if (origin && origin !== pagesOrigin && origin !== url.origin) throw new ApiError(403, "Этот источник не может обращаться к архиву.");
  if (request.method === "OPTIONS") return send(null, 204, origin);
  if(url.pathname.startsWith(packagePrefix))return applicationPackages(request,env,url,origin);
  const materialsResponse=await handleSchemeMaterials(request,env); if(materialsResponse)return materialsResponse;
  if (url.pathname==='/api/staff'||url.pathname.startsWith('/api/staff/'))
    return staffRoutes(request,env,url,origin);
  if (url.pathname === "/" && request.method === "GET") return send({service: "Общий архив ИС ИЦМ", application: pagesOrigin + "/dgp/"}, 200, origin);
  if (!env.DB) throw new ApiError(503, "Хранилище временно недоступно.");
  // A read immediately following another browser's successful write must use the primary.
  const db = typeof env.DB.withSession === "function" ? env.DB.withSession("first-primary") : env.DB;
  if (url.pathname === "/api/catalogs" || url.pathname.startsWith("/api/catalogs/"))
    return handleCatalog(request,env,db,url,origin);
  if (url.pathname === "/api/health" && request.method === "GET") {
    await db.prepare("SELECT id FROM dgp_checks LIMIT 1").first();
    await prepareStaffDirectory(env,db);
    return send({status: "ok"}, 200, origin);
  }
  const target=/^\/api\/(records|checks)\/([^/]+)$/.exec(url.pathname);
  if (url.pathname!=='/api/checks' && (!target || !uuidV4.test(target[2]))) throw new ApiError(404,'Запись не найдена.');
  const who=await staffSession(request,env);
  if (url.pathname==='/api/checks' && request.method==='GET') return send(await listChecks(db,url.searchParams),200,origin);
  if (target?.[1]==='records' && request.method==='PUT')
    return send(await saveInspection(request,db,env.BUCKET,who,target[2]),200,origin);
  if (target?.[1]==='checks' && request.method==='GET') {
    const row=await db.prepare('SELECT id,revision,created_at,updated_at,payload,work_snapshot FROM dgp_checks WHERE id=?').bind(target[2]).first();
    if (!row) throw new ApiError(404,'Проверка отсутствует.');
    return send(archivedResult(row),200,origin);
  }
  throw new ApiError(405,'Метод не поддерживается.');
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
