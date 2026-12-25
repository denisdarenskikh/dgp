import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';

function safeKey(key) {
  const clean = String(key).replace(/\\/g, '/');
  if (!clean || clean.includes('..') || clean.startsWith('/')) throw new Error('Некорректный ключ файла.');
  return clean;
}

export class FileBucket {
  constructor(root) {
    this.root = root;
    fs.mkdirSync(root, { recursive: true });
  }
  file(key) {
    return path.join(this.root, safeKey(key));
  }
  meta(key) {
    return this.file(key) + '.meta.json';
  }
  async put(key, value, options = {}) {
    const target = this.file(key);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    let bytes;
    if (Buffer.isBuffer(value) || value instanceof Uint8Array) bytes = Buffer.from(value);
    else if (typeof value === 'string') bytes = Buffer.from(value);
    else if (value instanceof ArrayBuffer) bytes = Buffer.from(value);
    else if (value?.getReader) {
      const chunks = [];
      const reader = value.getReader();
      for (;;) {
        const { done, value: chunk } = await reader.read();
        if (done) break;
        chunks.push(Buffer.from(chunk));
      }
      bytes = Buffer.concat(chunks);
    } else bytes = Buffer.from(String(value ?? ''));
    fs.writeFileSync(target, bytes);
    fs.writeFileSync(this.meta(key), JSON.stringify({
      httpMetadata: options.httpMetadata ?? {},
      customMetadata: options.customMetadata ?? {},
      size: bytes.length
    }));
  }
  async get(key) {
    const target = this.file(key);
    if (!fs.existsSync(target)) return null;
    const bytes = fs.readFileSync(target);
    const meta = fs.existsSync(this.meta(key)) ? JSON.parse(fs.readFileSync(this.meta(key), 'utf8')) : {};
    return {
      body: Readable.toWeb(Readable.from(bytes)),
      size: bytes.length,
      httpMetadata: meta.httpMetadata ?? {},
      customMetadata: meta.customMetadata ?? {},
      async arrayBuffer() { return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength); },
      async text() { return bytes.toString('utf8'); },
      async json() { return JSON.parse(bytes.toString('utf8')); }
    };
  }
  async head(key) {
    const target = this.file(key);
    if (!fs.existsSync(target)) return null;
    const stat = fs.statSync(target);
    const meta = fs.existsSync(this.meta(key)) ? JSON.parse(fs.readFileSync(this.meta(key), 'utf8')) : {};
    return { size: stat.size, httpMetadata: meta.httpMetadata ?? {}, customMetadata: meta.customMetadata ?? {} };
  }
  async delete(key) {
    const target = this.file(key);
    if (fs.existsSync(target)) fs.unlinkSync(target);
    if (fs.existsSync(this.meta(key))) fs.unlinkSync(this.meta(key));
  }
  async deleteTree(prefix) {
    const target = this.file(prefix);
    fs.rmSync(target, { recursive: true, force: true });
  }
}
