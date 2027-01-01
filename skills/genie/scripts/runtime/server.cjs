'use strict';

// Serve one public build with a response-only overlay on IPv4 loopback.
const { once } = require('node:events');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { pipeline } = require('node:stream/promises');
const { inject } = require('./live.cjs');
const { append, checkPath, logPath, events, history, replay } = require('./notes.cjs');

const OVERLAY = path.join(__dirname, 'overlay.js');
const READ = fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW;
const MAX_BYTES = 32768;
const MAX_IMAGE = 1500000;
const JPEG_PREFIX = 'data:image/jpeg;base64,';
const SCRIPT = 'text/javascript; charset=utf-8';
const TYPES = {
  '.html': 'text/html', '.htm': 'text/html', '.css': 'text/css', '.js': SCRIPT, '.mjs': SCRIPT,
  '.json': 'application/json', '.map': 'application/json', '.webmanifest': 'application/manifest+json',
  '.wasm': 'application/wasm', '.xml': 'application/xml', '.txt': 'text/plain', '.csv': 'text/csv',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.gif': 'image/gif',
  '.webp': 'image/webp', '.avif': 'image/avif', '.svg': 'image/svg+xml', '.ico': 'image/x-icon',
  '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.otf': 'font/otf',
  '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.ogg': 'audio/ogg', '.m4a': 'audio/mp4',
  '.mp4': 'video/mp4', '.webm': 'video/webm', '.ogv': 'video/ogg', '.vtt': 'text/vtt',
  '.glb': 'model/gltf-binary', '.gltf': 'model/gltf+json', '.pdf': 'application/pdf',
};

class HttpError extends Error {
  constructor(status) {
    super();
    this.status = status;
  }
}

function screenshot(data) {
  if (typeof data !== 'string' || !data.startsWith(JPEG_PREFIX)) throw new HttpError(400);
  const encoded = data.slice(JPEG_PREFIX.length);
  const image = Buffer.from(encoded, 'base64');
  // Node's decoder accepts non-base64 characters, so check the encoding too.
  if (image.length > MAX_IMAGE || image.toString('base64') !== encoded ||
      image[0] !== 0xff || image[1] !== 0xd8 || image[2] !== 0xff ||
      image.at(-2) !== 0xff || image.at(-1) !== 0xd9) throw new HttpError(400);
  return image;
}

function validId(id) {
  return typeof id === 'string' && /^[a-f0-9]{12}$/.test(id);
}

function validString(value, limit) {
  return typeof value === 'string' && value.isWellFormed() && [...value].length <= limit;
}

function record(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function event(route, data, project) {
  if (!record(data) || !validId(data.id)) throw new HttpError(400);
  const { id, archived, target, after, text, context, reopen, expected } = data;
  if (expected !== undefined && (!Number.isSafeInteger(expected) || expected < 1)) {
    throw new HttpError(400);
  }
  if (route === '/_feedback/replies') {
    const { submission, question } = data;
    if (!validId(submission) || !Number.isSafeInteger(question) || question < 1 ||
        !validString(text, 4000) || !text.trim() || Object.hasOwn(data, 'image')) {
      throw new HttpError(400);
    }
    return { type: 'reply', id, submission, question, text: text.trim() };
  }
  if (route === '/_feedback/archive') {
    if (typeof archived !== 'boolean') throw new HttpError(400);
    return { type: archived ? 'archive' : 'restore', id, expected };
  }
  if (route === '/_feedback/move') {
    if (!validId(target) || typeof after !== 'boolean') throw new HttpError(400);
    return { type: 'move', id, target, after };
  }
  if (!validString(text, 4000) || !text.trim() || !record(context) ||
      Object.keys(context).length > 16 || Object.entries(context).some(
        ([key, value]) => !/^[a-zA-Z]+$/.test(key) || !validString(value, 320),
      )) throw new HttpError(400);
  const row = { type: 'note', id, project, text: text.trim(), context, dictated: data.dictated === true };
  if (Object.hasOwn(data, 'reopen')) {
    if (!validId(reopen)) throw new HttpError(400);
    return { ...row, type: 'followup', id: reopen, submission: id, expected };
  }
  return row;
}

function header(req, name) {
  const values = req.headersDistinct[name];
  return values?.length === 1 ? values[0] : undefined;
}

async function post(server, req, res) {
  if (header(req, 'origin') !== 'http://' + server.authority) throw new HttpError(403);
  const writing = req.url === '/_feedback/notes';
  if (!writing && !['/_feedback/move', '/_feedback/archive', '/_feedback/replies'].includes(req.url)) {
    throw new HttpError(404);
  }
  const type = header(req, 'content-type')?.split(';', 1)[0].trim().toLowerCase();
  if (type !== 'application/json') throw new HttpError(415);
  const length = Number(header(req, 'content-length'));
  const limit = MAX_BYTES + (writing ? MAX_IMAGE * 4 / 3 + 64 : 0);
  if (!Number.isInteger(length) || length <= 0 || length > limit) throw new HttpError(413);

  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  let data, image;
  try {
    const json = new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks));
    data = JSON.parse(json);
    if (writing && record(data) && Object.hasOwn(data, 'image')) {
      image = screenshot(data.image);
      delete data.image;
    }
    const size = image ? Buffer.byteLength(JSON.stringify(data)) : length;
    if (size > MAX_BYTES) throw new HttpError(413);
  } catch (error) {
    throw error instanceof HttpError ? error : new HttpError(400);
  }

  const row = event(req.url, data, server.project);
  try {
    append(server.log, row, image);
  } catch (error) {
    if (error.code === 'GENIE_INVALID') throw new HttpError(400);
    if (error.code === 'GENIE_STALE') throw new HttpError(409);
    throw error;
  }
  res.writeHead(204).end();
}

// Require a regular file and check every parent against the original real path.
// The build can be replaced while the preview is running.
function regular(file) {
  try {
    const info = fs.lstatSync(file, { bigint: true });
    if (info.isFile() && fs.realpathSync.native(file) === file) return info;
  } catch (error) {
    if (!['ENOENT', 'ENOTDIR', 'ELOOP', 'ENAMETOOLONG'].includes(error.code)) throw error;
  }
}

function publicFile(root, file, message) {
  const parts = path.relative(root, file).split(path.sep);
  if (parts.some(part => !part || part.startsWith('.')) || !regular(file)) {
    throw Object.assign(new Error(message), { code: 'GENIE_INVALID' });
  }
}

function page(server) {
  const index = regular(server.index);
  const overlay = regular(OVERLAY);
  if (!index || !overlay) return;
  const key = [index, overlay].map(stat => [stat.ino, stat.mtimeNs, stat.size].join('/')).join(':');
  if (key !== server.cached?.key) {
    const html = fs.readFileSync(server.index, { flag: READ });
    const script = fs.readFileSync(OVERLAY, { flag: READ });
    server.cached = { key, ...inject(html, server.project, script, server.adapter) };
  }
  return server.cached;
}

function send(res, body, type) {
  res.writeHead(200, { 'Content-Type': type, 'Content-Length': body.length });
  res.end(body);
}

function asset(req, res, file) {
  const info = regular(file);
  if (!info) throw new HttpError(404);
  const type = TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream';
  res.setHeader('Content-Type', type);
  res.setHeader('Content-Length', String(info.size));
  if (req.method === 'HEAD') return res.end();
  const fd = fs.openSync(file, READ);
  return pipeline(fs.createReadStream(file, { fd }), res);
}

function get(server, req, res) {
  const { project, log } = server;
  // Inspect the original path before any URL dot-segment normalisation.
  const [, raw, query = ''] = /^([^?#]*)(\?[^#]+)?/.exec(req.url);
  let route;
  try {
    route = decodeURIComponent(raw);
  } catch {
    throw new HttpError(404);
  }

  const base = '/' + project + '/';
  if (route === '/' || route === '/' + project) {
    return res.writeHead(302, { Location: base + (route === '/' ? '' : query) }).end();
  }
  if (route === '/_feedback/overlay.js') {
    return send(res, fs.readFileSync(OVERLAY, { flag: READ }), SCRIPT);
  }
  if (route === '/_feedback/adapter.js' && server.adapter) return send(res, server.adapter, SCRIPT);
  const shot = /^\/_feedback\/shots\/([a-f0-9]{12}\.jpg)$/.exec(route);
  const decisions = /^\/_feedback\/decisions\/([a-f0-9]{12})$/.exec(route);
  if (shot || decisions || route === '/_feedback/queue') {
    if (header(req, 'x-playtest') !== project) throw new HttpError(403);
    if (shot) {
      try {
        checkPath(log);
      } catch (error) {
        if (error.code === 'GENIE_INVALID') throw new HttpError(403);
        throw error;
      }
      return asset(req, res, path.join(path.dirname(log), project, shot[1]));
    }
    const logRows = events(log);
    if (decisions) {
      if (!logRows.some(row => row.type === 'note' && row.id === decisions[1])) throw new HttpError(404);
      const result = history(logRows, decisions[1], true);
      return send(res, Buffer.from(JSON.stringify(result)), 'application/json');
    }
    const items = replay(logRows, { revisions: true });
    const rows = Array.from(items.values(), item => {
      const { id, text, status, updated, message, shots = [], revision, choices, recommend } = item;
      return { id, text, status, updated, message, shots, revision, choices, recommend,
        try: item.try, hasDecisions: !!item.latestDecision };
    });
    const build = page(server);
    if (build) res.setHeader('X-Preview-Version', build.version);
    return send(res, Buffer.from(JSON.stringify(rows)), 'application/json');
  }
  if (route === base || route === base + 'index.html') {
    const build = page(server);
    if (!build) throw new HttpError(404);
    return send(res, build.html, 'text/html; charset=utf-8');
  }
  if (!route.startsWith(base) || route.includes('\0') || route.includes('\\')) throw new HttpError(404);
  const parts = route.slice(base.length).split('/');
  if (parts.some(part => !part || part.startsWith('.'))) throw new HttpError(404);
  return asset(req, res, path.join(path.dirname(server.index), ...parts));
}

async function handle(server, req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  try {
    if (header(req, 'host') !== server.authority) throw new HttpError(403);
    if ('transfer-encoding' in req.headers) throw new HttpError(415);
    if (req.method === 'POST') return await post(server, req, res);
    if (req.method === 'GET' || req.method === 'HEAD') return await get(server, req, res);
    throw new HttpError(405);
  } catch (error) {
    // Keep request URLs, payloads, paths and storage errors out of responses and logs.
    if (res.headersSent || res.destroyed) return res.destroy();
    res.removeHeader('Content-Length');
    res.writeHead(error instanceof HttpError ? error.status : 500).end();
  }
}

async function preview({ project, root, port = 8765, build, adapter }) {
  const log = logPath(project, root);
  const folder = path.resolve(root, build ?? path.join('dist', project));
  const index = path.join(folder, 'index.html');
  if (folder === root) {
    throw Object.assign(new Error('Choose a public build directory inside the project'), { code: 'GENIE_INVALID' });
  }
  publicFile(root, index, 'Choose a public build with a regular index.html inside the project');
  let script;
  if (adapter != null) {
    const source = path.resolve(root, adapter);
    const message = 'Choose a trusted .js adapter within the project';
    if (path.extname(source) !== '.js') throw Object.assign(new Error(message), { code: 'GENIE_INVALID' });
    publicFile(root, source, message);
    script = fs.readFileSync(source, { flag: READ });
  }

  const server = http.createServer((req, res) => handle(server, req, res));
  Object.assign(server, { project, log, index, adapter: script });
  server.setTimeout(10000);
  server.listen({ host: '127.0.0.1', port });
  await once(server, 'listening');
  server.authority = '127.0.0.1:' + server.address().port;
  return server;
}

module.exports = { preview };
