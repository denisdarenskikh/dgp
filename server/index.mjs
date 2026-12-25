import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDatabase } from './db.mjs';
import { FileBucket } from './bucket.mjs';
import { seedCatalogs } from './seed.mjs';
import worker from './worker.mjs';

const root = path.dirname(fileURLToPath(import.meta.url));
const port = Number(process.env.PORT || 3000);

async function waitForDatabase(url) {
  for (let attempt = 0; attempt < 40; attempt++) {
    try {
      return await openDatabase(url, path.join(root, 'schema.sql'));
    } catch (error) {
      if (attempt === 39) throw error;
      await new Promise(resolve => setTimeout(resolve, 1000));
    }
  }
}

function toRequest(req) {
  const host = req.headers.host || 'localhost';
  const url = `http://${host}${req.url}`;
  const headers = new Headers();
  for (const [key, value] of Object.entries(req.headers)) {
    if (value == null) continue;
    headers.set(key, Array.isArray(value) ? value.join(', ') : value);
  }
  const init = { method: req.method, headers };
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    init.body = req;
    init.duplex = 'half';
  }
  return new Request(url, init);
}

async function writeResponse(res, response) {
  res.statusCode = response.status;
  response.headers.forEach((value, key) => res.setHeader(key, value));
  if (!response.body) {
    res.end();
    return;
  }
  const reader = response.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    res.write(Buffer.from(value));
  }
  res.end();
}

const db = await waitForDatabase(process.env.DATABASE_URL);
const bucket = new FileBucket(process.env.FILES_ROOT || path.join(root, 'data/files'));
await seedCatalogs(db, bucket);

const env = {
  DB: db,
  BUCKET: bucket,
  DGP_ADMIN_PASSWORD: process.env.DGP_ADMIN_PASSWORD,
  DGP_EXAMPLE_SERVICE_NUMBERS: process.env.DGP_EXAMPLE_SERVICE_NUMBERS || '{}'
};

const server = http.createServer(async (req, res) => {
  try {
    const response = await worker.fetch(toRequest(req), env);
    await writeResponse(res, response);
  } catch (error) {
    console.error(error);
    res.statusCode = 503;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(JSON.stringify({ error: 'Общий архив временно недоступен.' }));
  }
});

server.listen(port, '0.0.0.0', () => {
  console.log('ИС ИЦМ слушает порт ' + port);
});
