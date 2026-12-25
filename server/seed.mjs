import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));

function geometryDir() {
  const candidates = [
    path.join(root, 'web/examples/catalogs/geometry'),
    path.join(root, '../web/examples/catalogs/geometry')
  ];
  return candidates.find(dir => fs.existsSync(dir));
}

async function hash(text) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(bytes), value => value.toString(16).padStart(2, '0')).join('');
}

function catalogPublicFeature(raw, kind) {
  const properties = raw?.properties || {};
  const cad = typeof properties.cadnumber === 'string' ? properties.cadnumber : (properties.cadnumber ?? null);
  const next = kind === 'ksio'
    ? { cadnumber: cad, shortNameKsio: properties.shortNameKsio ?? null }
    : { cadnumber: cad };
  return { type: 'Feature', properties: next, geometry: raw.geometry ?? null };
}

export async function seedCatalogs(db, bucket) {
  const dir = geometryDir();
  if (!dir) throw new Error('Стартовые слои не найдены.');
  const heads = await db.prepare('SELECT kind FROM dgp_catalog_heads').all();
  const have = new Set(heads.results.map(row => row.kind));
  for (const kind of ['ksio', 'parcels']) {
    if (have.has(kind)) continue;
    const files = fs.readdirSync(dir).filter(name => name.startsWith(kind + '-') && name.endsWith('.geojson.gz')).sort();
    if (!files.length) throw new Error('Нет стартовых частей слоя ' + kind);
    const id = crypto.randomUUID();
    const created = new Date().toISOString();
    await db.prepare('INSERT INTO dgp_catalog_versions(id,kind,base_id,created_at) VALUES(?,?,?,?)')
      .bind(id, kind, null, created).run();
    let named = 0;
    for (const [part, file] of files.entries()) {
      const raw = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(dir, file))).toString('utf8'));
      const features = raw.features.map(feature => catalogPublicFeature(feature, kind));
      const rows = features.map(({ properties: p }) => kind === 'ksio' ? [p.cadnumber, p.shortNameKsio] : [p.cadnumber]);
      named += rows.filter(row => row[0] !== null && row[0] !== '').length;
      const index = JSON.stringify(rows);
      const text = JSON.stringify({ type: 'FeatureCollection', features });
      const digest = await hash(text);
      const key = 'catalogs/v1/' + id + '/' + part + '/' + digest + '.geojson';
      await bucket.put(key, text, { httpMetadata: { contentType: 'application/geo+json; charset=utf-8' } });
      await db.prepare(`INSERT INTO dgp_catalog_parts(version_id,part,hash,features,named,index_rows)
        VALUES(?,?,?,?,?,?)`).bind(id, part, digest, rows.length, rows.filter(r => r[0] !== null).length, index).run();
    }
    if (!named) throw new Error('Стартовый слой ' + kind + ' не содержит кадастровых номеров.');
    await db.batch([
      db.prepare('INSERT INTO dgp_catalog_heads(kind,version_id) VALUES(?,?)').bind(kind, id),
      db.prepare(`UPDATE dgp_catalog_versions SET published_at=?,parts=?,
        features=(SELECT SUM(p.features) FROM dgp_catalog_parts p WHERE p.version_id=?)
        WHERE id=?`).bind(created, files.length, id, id)
    ]);
  }
}
