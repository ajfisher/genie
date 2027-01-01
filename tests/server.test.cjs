'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');

const { append, logPath, pending } = require('../skills/genie/scripts/runtime/notes.cjs');
const { preview } = require('../skills/genie/scripts/runtime/server.cjs');

const note = { id: '111111111111', text: 'A note\nwith two lines 🌲', context: { date: 'Spring' } };
const other = '222222222222';
const playtest = { 'X-Playtest': 'sample' };
const original = '<body>demo</body>';

async function fixture(t, options = {}) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'genie-server-')));
  const build = path.join(root, 'dist', 'sample');
  const index = path.join(build, 'index.html');
  const servers = [];
  t.after(async () => {
    for (const server of servers) await new Promise(resolve => server.close(resolve));
    fs.rmSync(root, { recursive: true, force: true });
  });

  fs.mkdirSync(build, { recursive: true });
  fs.writeFileSync(index, original);
  if (options.adapter) {
    fs.copyFileSync(path.join(__dirname, '../examples/lamp.adapter.js'), path.join(root, options.adapter));
  }
  async function start(overrides) {
    const server = await preview({ project: 'sample', root, port: 0, ...overrides });
    servers.push(server);
    return server;
  }
  const { log, authority } = await start(options);
  const origin = 'http://' + authority;

  // Keep the raw request target intact, including dot segments and escapes.
  async function request(method, url, headers, body) {
    const response = await new Promise((resolve, reject) => {
      const req = http.request(origin, { method, path: url, headers, agent: false }, resolve);
      req.on('error', reject);
      req.setTimeout(3000, () => req.destroy(new Error('Preview request timed out')));
      req.end(body);
    });
    const chunks = [];
    for await (const chunk of response) chunks.push(chunk);
    return { status: response.statusCode, headers: response.headers, body: Buffer.concat(chunks) };
  }
  const get = (url, headers) => request('GET', url, headers);
  const readQueue = () => get('/_feedback/queue', playtest);
  async function post(data, route = 'notes', headers = {}) {
    const result = await request('POST', '/_feedback/' + route, {
      Origin: origin, 'Content-Type': 'application/json', ...headers,
    }, JSON.stringify(data));
    return result.status;
  }
  return { root, build, index, log, start, request, get, readQueue, post, origin };
}

test('log', async t => {
  const { log, post } = await fixture(t);
  assert.equal(await post(note), 204);
  assert.equal(await post(note), 204);
  assert.equal(await post({ ...note, text: 'Changed' }), 400);
  assert.equal(fs.readFileSync(log, 'utf8').trimEnd().split('\n').length, 1);
  const saved = pending(log).get(note.id);
  assert.equal(saved.text, note.text);
  assert.equal(saved.project, 'sample');
  assert.deepEqual(saved.context, note.context);
  append(log, { type: 'done', id: note.id });
  assert.equal(pending(log).size, 0);
  assert.equal(await post(note), 204);
  assert.equal(fs.readFileSync(log, 'utf8').trimEnd().split('\n').length, 2);
  assert.throws(() => append(log, { type: 'done', id: 'abc' }));
});

test('replies are scoped to the latest question and decisions load on demand', async t => {
  const { post, get, readQueue, log } = await fixture(t);
  const current = async () => JSON.parse((await readQueue()).body)[0];
  const route = '/_feedback/decisions/' + note.id;
  assert.equal((await get(route)).status, 403);
  assert.equal((await get(route, playtest)).status, 404);
  assert.equal(await post(note), 204);
  append(log, { type: 'required', id: note.id, message: 'Reset?' });
  const first = await current();
  assert.equal(first.hasDecisions, false);
  const reply = { id: note.id, question: first.revision, submission: other, text: 'Only on close' };
  assert.equal(await post(reply, 'replies', { Origin: 'https://example.org' }), 403);
  for (const bad of [{ text: ' ' }, { text: 'x'.repeat(4001) }, { submission: '' }, { image: 'bad' },
    { question: '2' }, { question: 0 }, { question: 1.5 }]) {
    assert.equal(await post({ ...reply, ...bad }, 'replies'), 400);
  }
  append(log, { type: 'required', id: note.id, message: 'When?', choices: ['On close', 'Never'],
    recommend: 'On close for a fresh demo.' });
  assert.equal(await post(reply, 'replies'), 409);
  const next = await current();
  assert.deepEqual(next.choices, ['On close', 'Never']);
  assert.equal(next.recommend, 'On close for a fresh demo.');
  reply.question = next.revision;
  assert.equal(await post(reply, 'replies'), 204);
  assert.equal(await post({ ...reply, submission: 'bbbbbbbbbbbb' }, 'replies'), 409);
  assert.equal(await post({ ...reply, text: 'Edited' }, 'replies'), 400);
  assert.equal(pending(log).get(note.id).latestDecision.answer, reply.text);
  assert.equal((await current()).status, 'queued');
  assert.equal((await current()).hasDecisions, true);
  assert.ok(!(await readQueue()).body.includes(reply.text));
  const [decision] = JSON.parse((await get(route, playtest)).body);
  assert.equal(decision.answer, reply.text);
  assert.equal(decision.question, next.message);
  assert.ok(!('context' in decision));
  append(log, { type: 'done', id: note.id, message: 'Checked', try: 'Test again' });
  assert.equal(await post(reply, 'replies'), 204);
  const done = await current();
  assert.equal(done.try, 'Test again');
  const file = { id: note.id, archived: true };
  assert.equal(await post({ ...file, expected: next.revision }, 'archive'), 409);
  assert.equal(await post({ ...file, expected: done.revision }, 'archive'), 204);
  assert.equal(await post({ ...note, id: 'ffffffffffff', reopen: note.id, expected: done.revision }), 409);
  assert.equal((await current()).status, 'archived');
});

test('screenshots stay private and survive a follow-up', async t => {
  const { log, post, get } = await fixture(t);
  const jpeg = Buffer.from('ffd8ffe074657374ffd9', 'hex');
  const prefix = 'data:image/jpeg;base64,';
  const image = prefix + jpeg.toString('base64');
  for (const bad of [false, 'data:text/plain,hello', prefix + '!!!!', prefix + 'YWJj', image + '!']) {
    assert.equal(await post({ ...note, image: bad }), 400);
  }
  assert.equal(fs.existsSync(log), false);
  assert.equal(await post({ ...note, image }), 204);
  assert.equal(await post({ ...note, image }), 204);
  assert.ok(!fs.readFileSync(log, 'utf8').includes(image));
  assert.deepEqual(pending(log).get(note.id).shots, [note.id + '.jpg']);
  const url = '/_feedback/shots/' + note.id + '.jpg';
  assert.equal((await get(url)).status, 403);
  const download = await get(url, playtest);
  assert.equal(download.status, 200);
  assert.deepEqual(download.body, jpeg);
  assert.equal((await get(url + '/../../sample.jsonl', playtest)).status, 404);
  append(log, { type: 'done', id: note.id });
  assert.equal(await post({ ...note, image, id: other, reopen: note.id }), 204);
  assert.deepEqual(pending(log).get(note.id).shots, [note.id + '.jpg', other + '.jpg']);
});

test('injection changes only the preview and tracks index revisions', async t => {
  const { get, readQueue, log, build, index } = await fixture(t);
  for (const [url, location] of [['/', '/sample/'], ['/sample?test=1', '/sample/?test=1']]) {
    const redirect = await get(url);
    assert.equal(redirect.status, 302);
    assert.equal(redirect.headers.location, location);
  }
  const version = (await readQueue()).headers['x-preview-version'];
  assert.ok(version);
  for (const url of ['/sample/', '/sample/index.html?demo=1']) {
    const page = await get(url);
    assert.equal(page.status, 200);
    const html = page.body.toString();
    assert.match(html, /<body>demo<script src="\/_feedback\/overlay\.js".*<\/script><\/body>/);
    assert.ok(html.includes('data-version="' + version + '"'));
    assert.doesNotMatch(html, /adapter\.js|data-adapter/);
  }
  assert.equal((await get('/_feedback/adapter.js')).status, 404);
  assert.equal((await get('/_feedback/overlay.js')).status, 200);
  assert.equal(fs.readFileSync(index, 'utf8'), original);
  fs.writeFileSync(path.join(build, 'asset.js'), 'asset');
  const asset = await get('/sample/asset.js');
  assert.equal(asset.status, 200);
  assert.equal(asset.body.toString(), 'asset');
  assert.equal((await readQueue()).headers['x-preview-version'], version);
  fs.writeFileSync(index, '<main>updated</main>');
  const updated = (await readQueue()).headers['x-preview-version'];
  assert.ok(updated && updated !== version);
  assert.match((await get('/sample/')).body.toString(), /^<main>updated<\/main><script/);
  assert.equal(fs.existsSync(log), false);
});

test('the v1 adapter is loaded once and injected before the overlay', async t => {
  const { root, get, index } = await fixture(t, { adapter: 'adapter.js' });
  const adapter = path.join(root, 'adapter.js');
  const expected = fs.readFileSync(adapter);
  fs.writeFileSync(adapter, 'changed');
  const script = await get('/_feedback/adapter.js');
  assert.equal(script.status, 200);
  assert.deepEqual(script.body, expected);
  const html = (await get('/sample/')).body.toString();
  assert.match(html, /adapter\.js.*overlay\.js.*data-adapter="1"/s);
  assert.equal(fs.readFileSync(index, 'utf8'), original);
});

test('invalid adapter paths are rejected before listening', async t => {
  const { root, start } = await fixture(t);
  fs.mkdirSync(path.join(root, '.local'));
  fs.writeFileSync(path.join(root, '.local', 'secret.js'), 'private');
  fs.writeFileSync(path.join(root, 'adapter.txt'), 'text');
  fs.symlinkSync('adapter.txt', path.join(root, 'linked.js'));
  for (const adapter of ['missing.js', '.local/secret.js', 'adapter.txt', 'linked.js']) {
    await assert.rejects(start({ adapter }));
  }
});

test('done cannot be overwritten by a stale status', async t => {
  const { log, post } = await fixture(t);
  assert.equal(await post(note), 204);
  append(log, { type: 'done', id: note.id });
  assert.throws(() => append(log, { type: 'working', id: note.id }));
  assert.equal(pending(log).size, 0);
  assert.equal(fs.readFileSync(path.join(path.dirname(log), '.gitignore'), 'utf8'), '*\n');
});

test('a missing final newline is accepted and an interrupted log is preserved', async t => {
  const { log, readQueue } = await fixture(t);
  fs.mkdirSync(path.dirname(log), { recursive: true });
  fs.writeFileSync(log, JSON.stringify({
    ...note, type: 'note', project: 'sample', dictated: false, at: '2026-01-01T09:00:00+00:00',
  }));
  append(log, { type: 'working', id: note.id });
  assert.equal(pending(log).get(note.id).status, 'working');
  fs.appendFileSync(log, '{"type":');
  const broken = fs.readFileSync(log);
  assert.throws(() => append(log, { type: 'done', id: note.id }), /row 3/);
  assert.deepEqual(fs.readFileSync(log), broken);
  assert.equal((await readQueue()).status, 500);
});

test('hidden files and symlinks are excluded from the build', async t => {
  const { get, start, build, index } = await fixture(t);
  fs.writeFileSync(path.join(build, '.env'), 'private');
  fs.symlinkSync('.env', path.join(build, 'safe.txt'));
  for (const url of ['/sample/.env', '/sample/%2eenv', '/sample/safe.txt']) {
    assert.equal((await get(url)).status, 404);
  }
  fs.unlinkSync(index);
  fs.symlinkSync('.env', index);
  assert.equal((await get('/sample/')).status, 404);
  await assert.rejects(start({ build }));
});

test('a follow-up reopens its original ID exactly once with fresh context', async t => {
  const { post, log } = await fixture(t);
  assert.equal(await post(note), 204);
  const extra = { id: other, reopen: note.id, text: 'More detail', context: { date: 'Summer' } };
  assert.equal(await post(extra), 400);
  append(log, { type: 'done', id: note.id });
  assert.equal(await post(extra), 204);
  assert.equal(await post(extra), 204);
  const items = pending(log);
  assert.deepEqual([...items.keys()], [note.id]);
  const item = items.get(note.id);
  assert.equal(item.text.split(extra.text).length, 2);
  assert.ok(item.text.includes(note.text));
  assert.equal(item.status, 'queued');
  assert.deepEqual(item.context, extra.context);
  assert.equal(await post({ ...extra, text: 'New' }), 400);
});

test('archive and restore preserve resolutions until reopening', async t => {
  const { post, log, readQueue } = await fixture(t);
  const archive = archived => post({ id: note.id, archived }, 'archive');
  assert.equal(await post(note), 204);
  assert.equal(await archive(true), 400);
  append(log, { type: 'done', id: note.id, message: 'Updated the mill' });
  assert.equal(await archive('yes'), 400);
  for (const archived of [true, false, true]) {
    assert.equal(await archive(archived), 204);
    assert.equal(await archive(archived), 204);
    assert.equal(pending(log).size, 0);
    const [item] = JSON.parse((await readQueue()).body);
    assert.equal(item.status, archived ? 'archived' : 'done');
    assert.equal(item.message, 'Updated the mill');
  }
  assert.equal(fs.readFileSync(log, 'utf8').trimEnd().split('\n').length, 5);
  assert.equal(await post({ ...note, id: other, reopen: note.id, text: 'Again' }), 204);
  assert.equal(await archive(true), 400);
  assert.ok(pending(log).get(note.id).text.includes('Again'));
});

test('moving a note changes priority independently of its status', async t => {
  const { post, log, request } = await fixture(t);
  assert.equal(await post(note), 204);
  assert.equal(await post({ ...note, id: other }), 204);
  const move = { id: other, target: note.id, after: false };
  const result = await request('POST', '/_feedback/move', { 'Content-Type': 'application/json' },
    JSON.stringify(move));
  assert.equal(result.status, 403);
  assert.equal(await post(move, 'move'), 204);
  assert.deepEqual([...pending(log).keys()], [other, note.id]);
  append(log, { id: other, type: 'working' });
  assert.equal(pending(log).get(other).priority, 1);
  assert.equal(await post({ ...move, after: true }, 'move'), 204);
  assert.equal(pending(log).get(other).priority, 2);
  assert.equal(await post({}, 'move'), 400);
});

test('queue snapshots expose status without private context', async t => {
  const { get, post, log, readQueue } = await fixture(t);
  assert.equal((await get('/_feedback/queue')).status, 403);
  assert.equal(await post(note), 204);
  for (const type of ['queued', 'working', 'required', 'working', 'done']) {
    if (type !== 'queued') append(log, { type, id: note.id, message: 'Which view?' });
    const result = await readQueue();
    assert.equal(result.status, 200);
    const [item] = JSON.parse(result.body);
    assert.equal(item.status, type);
    assert.ok(!('context' in item));
    assert.equal(pending(log).has(note.id), type !== 'done');
  }
});

test('malformed and oversized requests are rejected before writing', async t => {
  const { post, log, origin, request } = await fixture(t);
  for (const data of [
    null, [], {}, { ...note, id: 'wrong' }, { ...note, reopen: 'wrong' },
    ...[' ', null, 'x'.repeat(4001), '\ud800'].map(text => ({ ...note, text })),
    ...[[], { bad1: 'a' }, { a: 0 }, { a: 'x'.repeat(321) }].map(context => ({ ...note, context })),
  ]) assert.equal(await post(data), 400);
  const headers = { Origin: origin, 'Content-Type': 'application/json' };
  for (const body of ['{', Buffer.from([0xff])]) {
    assert.equal((await request('POST', '/_feedback/notes', headers, body)).status, 400);
  }
  assert.equal(await post(note, 'notes', { 'Transfer-Encoding': 'chunked' }), 415);
  assert.equal(await post(note, 'notes', { 'Content-Type': 'text/plain' }), 415);
  assert.equal(await post({ ...note, extra: 'x'.repeat(32768) }), 413);
  assert.equal(fs.existsSync(log), false);
});

test('preview enforces host, origin and private queue paths', async t => {
  const { get, post, build, root, log } = await fixture(t);
  assert.equal(await post(note, 'notes', { Origin: 'https://example.org' }), 403);
  assert.equal((await get('/sample/', { Host: 'example.org' })).status, 403);
  assert.equal(fs.existsSync(log), false);
  assert.equal(await post(note), 204);
  fs.symlinkSync(log, path.join(build, 'link'));
  for (const url of ['/_feedback/notes', '/.local/feedback/sample.jsonl', '/sample/link',
    '/sample/../../.local/feedback/sample.jsonl']) {
    assert.equal((await get(url)).status, 404);
  }
  assert.throws(() => logPath('../sample', root));
});
