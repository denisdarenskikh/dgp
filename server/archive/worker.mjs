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
const catalogs = new Set([null, "v8-original", "previous"]);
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

async function parseBody(request) {
  if (request.headers.get("Content-Type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    throw new ApiError(415, "Требуется JSON.");
  }
  if (Number(request.headers.get("Content-Length")) > maxPayloadBytes) throw new ApiError(413, "Запись слишком велика.");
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
      if (bytes > maxPayloadBytes) {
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
  if (row.edit_hash !== owner) throw new ApiError(403, "Этот ключ не позволяет изменить проверку.");
  if (incoming.revision > row.revision) {
    const changed = await db.prepare(`UPDATE dgp_checks SET revision=?, updated_at=?, payload=?
      WHERE id=? AND edit_hash=? AND revision < ?`).bind(incoming.revision, iso, incoming.payload, id, owner, incoming.revision).run();
    if (changed.meta.changes === 1) return {status: 200, body: {id, revision: incoming.revision}};
    row = await findRow(db, id);
    if (!row) throw new ApiError(404, "Проверка отсутствует.");
    if (row.edit_hash !== owner) throw new ApiError(403, "Этот ключ не позволяет изменить проверку.");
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
    headers.set("Access-Control-Allow-Methods", "GET, PUT, DELETE, OPTIONS");
    headers.set("Access-Control-Allow-Headers", "Authorization, Content-Type");
    headers.set("Access-Control-Max-Age", "600");
  }
  if (status === 429) headers.set("Retry-After", "300");
  return new Response(body == null ? null : JSON.stringify(body), {status, headers});
}

async function handle(request, env) {
  const url = new URL(request.url);
  const origin = request.headers.get("Origin");
  if (origin && origin !== pagesOrigin && origin !== url.origin) throw new ApiError(403, "Этот источник не может обращаться к архиву.");
  if (request.method === "OPTIONS") return send(null, 204, origin);
  if (url.pathname === "/" && request.method === "GET") return send({service: "Общий архив ИС ИЦМ", application: pagesOrigin + "/dgp/"}, 200, origin);
  if (!env.DB) throw new ApiError(503, "Хранилище временно недоступно.");
  // A read immediately following another browser's successful write must use the primary.
  const db = typeof env.DB.withSession === "function" ? env.DB.withSession("first-primary") : env.DB;
  if (url.pathname === "/api/health" && request.method === "GET") {
    await db.prepare("SELECT id FROM dgp_checks LIMIT 1").first();
    return send({status: "ok"}, 200, origin);
  }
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
    const deletion = await db.prepare("DELETE FROM dgp_checks WHERE id=? AND edit_hash=?").bind(id, owner).run();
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
