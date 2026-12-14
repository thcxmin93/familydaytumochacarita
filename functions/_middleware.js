// Videos y canciones: Cloudflare Pages no responde "por partes" (Range), y sin eso el reproductor
// no puede adelantar ni retroceder. Esto agrega esa respuesta para los archivos de audio y video.
const MEDIA = /\.(mp4|m4v|webm|mov|mp3|m4a|wav|ogg)$/i;
export async function onRequest({ request, next }) {
  const url = new URL(request.url);
  if (!MEDIA.test(url.pathname) || (request.method !== 'GET' && request.method !== 'HEAD')) return next();
  const res = await next();
  if (res.status !== 200) return res;
  const headers = new Headers(res.headers);
  headers.set('Accept-Ranges', 'bytes');
  headers.delete('Content-Encoding');
  const range = request.headers.get('Range');
  const m = range && /^bytes=(\d*)-(\d*)$/.exec(range.trim());
  if (!m) return new Response(request.method === 'HEAD' ? null : res.body, { status: 200, headers });
  const buf = await res.arrayBuffer();
  const size = buf.byteLength;
  let start, end;
  if (m[1] === '') { start = Math.max(0, size - Number(m[2])); end = size - 1; }
  else { start = Number(m[1]); end = m[2] === '' ? size - 1 : Math.min(Number(m[2]), size - 1); }
  if (start >= size || start > end) {
    headers.set('Content-Range', `bytes */${size}`);
    return new Response(null, { status: 416, headers });
  }
  headers.set('Content-Range', `bytes ${start}-${end}/${size}`);
  headers.set('Content-Length', String(end - start + 1));
  return new Response(request.method === 'HEAD' ? null : buf.slice(start, end + 1), { status: 206, headers });
}
