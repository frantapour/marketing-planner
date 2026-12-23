'use strict';
// Uploaded creatives: files kept on the volume beside the plans, each described by a library/<id> document.
// Only signed-in people can open them. They never go in the repository.
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const MB = 1024 * 1024, FILE_MB = 60;
const ID = /^[A-Za-z0-9_-]{1,64}$/;
const TYPES = { 'image/png': 'Image', 'image/jpeg': 'Image', 'image/gif': 'Image', 'image/webp': 'Image', 'video/mp4': 'Video', 'video/quicktime': 'Video', 'video/webm': 'Video', 'application/pdf': 'Document' };
// The type is read from the file itself, not from its name or what the browser says.
function sniff(b) {
  const s = b.toString('latin1', 0, 16);
  if (s.startsWith('\x89PNG\r\n')) return 'image/png';
  if (s.startsWith('\xff\xd8\xff')) return 'image/jpeg';
  if (/^GIF8[79]a/.test(s)) return 'image/gif';
  if (s.startsWith('RIFF') && s.slice(8, 12) === 'WEBP') return 'image/webp';
  if (s.slice(4, 8) === 'ftyp') return s.slice(8, 10) === 'qt' ? 'video/quicktime' : /^(avif|avis|heic|heix|mif1)/.test(s.slice(8, 12)) ? '' : 'video/mp4';
  if (s.startsWith('\x1aE\xdf\xa3')) return 'video/webm';
  if (s.startsWith('%PDF-')) return 'application/pdf';
  return '';
}
const fail = (code, message) => Object.assign(Error(message), { code });

function create(dataDir, totalMb = 300) {
  const dir = path.join(dataDir, 'creatives');
  const fileOf = id => path.join(dir, id);
  const used = () => { try { return fs.readdirSync(dir).reduce((s, f) => s + fs.statSync(path.join(dir, f)).size, 0); } catch { return 0; } };
  let busy = false; // one at a time, so two uploads cannot pass the storage check together

  async function receive(req) {
    const size = +req.headers['content-length'];
    if (!(size > 0)) throw fail(400, 'Choose a file first.');
    if (size > FILE_MB * MB) throw fail(413, 'This file is over ' + FILE_MB + ' MB. Keep it in SharePoint and add its link in the Content library.');
    if (busy) throw fail(409, 'Another creative is uploading. Try again in a moment.');
    busy = true;
    const id = randomUUID(), tmp = fileOf(id + '.part');
    try {
      if (used() + size > totalMb * MB) throw fail(507, 'Creative storage is full (' + totalMb + ' MB). Remove old files in the Content library first.');
      fs.mkdirSync(dir, { recursive: true });
      const out = await fs.promises.open(tmp, 'w', 0o600);
      let got = 0, first = Buffer.alloc(0);
      try {
        for await (const chunk of req) {
          got += chunk.length;
          if (got > size) throw fail(400, 'The upload did not match its size. Try again.');
          if (first.length < 16) first = Buffer.concat([first, chunk.subarray(0, 16)]);
          await out.write(chunk);
        }
      } finally { await out.close(); }
      if (got !== size) throw fail(400, 'The upload stopped early. Try again.');
      const type = sniff(first);
      if (!type) throw fail(415, 'Use a PNG, JPG, GIF, WebP, MP4, MOV, WebM or PDF file.');
      fs.renameSync(tmp, fileOf(id));
      return { id, type, size, fmt: TYPES[type] };
    } finally { busy = false; fs.rmSync(tmp, { force: true }); }
  }

  // Sends a file, in parts when the browser asks (video needs that to seek).
  function serve(req, res, id, item, headers) {
    let stat = null;
    if (ID.test(id) && Object.hasOwn(TYPES, item?.up?.type || '')) try { stat = fs.statSync(fileOf(id)); } catch { /* removed */ }
    if (!stat) return false;
    const h = { ...headers, 'Content-Type': item.up.type, 'Content-Disposition': 'inline', 'Accept-Ranges': 'bytes', 'Cache-Control': 'private, no-cache', ETag: '"' + id + '"' };
    // A file never changes, so a browser that has it only checks that it is still here and still allowed.
    if (req.headers['if-none-match'] === h.ETag) { res.writeHead(304, { 'Cache-Control': h['Cache-Control'], ETag: h.ETag }); res.end(); return true; }
    const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
    let from = 0, to = stat.size - 1, code = 200;
    if (m && (m[1] || m[2])) {
      if (m[1]) { from = +m[1]; if (m[2]) to = Math.min(to, +m[2]); } else from = Math.max(0, stat.size - +m[2]);
      if (from > to) { res.writeHead(416, { ...headers, 'Content-Range': 'bytes */' + stat.size }); res.end(); return true; }
      code = 206; h['Content-Range'] = `bytes ${from}-${to}/${stat.size}`;
    }
    res.writeHead(code, { ...h, 'Content-Length': to - from + 1 });
    if (req.method === 'HEAD') res.end();
    else fs.createReadStream(fileOf(id), { start: from, end: to }).on('error', () => res.destroy()).pipe(res);
    return true;
  }
  const remove = id => { if (ID.test(id)) fs.rmSync(fileOf(id), { force: true }); };
  return { receive, serve, remove };
}
module.exports = { create, sniff, FILE_MB };
