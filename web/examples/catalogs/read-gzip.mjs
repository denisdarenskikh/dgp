/** Read a checked project's gzip JSON file, including hosts serving Content-Encoding: gzip. */
export async function readGzipJSON(response) {
  if (!response.ok) throw new Error(`Не удалось загрузить данные (HTTP ${response.status}).`);
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes[0] !== 0x1f || bytes[1] !== 0x8b) return JSON.parse(new TextDecoder().decode(bytes));
  if (typeof DecompressionStream === 'function') {
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
    return new Response(stream).json();
  }
  const {ungzip} = await import('./pako-inflate.mjs');
  return JSON.parse(new TextDecoder().decode(ungzip(bytes)));
}
