'use strict';

// Exercise a copied skill from outside both the checkout and the installation.
const assert = require('node:assert/strict');
const { spawn, spawnSync } = require('node:child_process');
const { once } = require('node:events');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createInterface } = require('node:readline');
const { test } = require('node:test');

const { append, logPath } = require('../skills/genie/scripts/runtime/notes.cjs');
const id = 'abcd01234567';

function fixture(t) {
  const cwd = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'genie-cli-')));
  t.after(() => fs.rmSync(cwd, { recursive: true, force: true }));
  const install = path.join(cwd, 'skill installation');
  const skill = path.join(install, 'skills/genie');
  const target = path.join(cwd, 'other checkout');
  fs.cpSync(path.join(__dirname, '../skills/genie'), skill, { recursive: true });
  fs.mkdirSync(target);
  const cli = path.join(skill, 'scripts/genie.cjs');

  function command(args, { root = target, project = 'lamp' } = {}) {
    return [cli, '--root', root, '--project', project, ...args];
  }

  function run(args, { ok = true, ...options } = {}) {
    const result = spawnSync(process.execPath, command(args, options), {
      cwd, encoding: 'utf8', timeout: 4000, killSignal: 'SIGKILL',
    });
    assert.ifError(result.error);
    assert.equal(result.signal, null);
    assert.equal(result.status === 0, ok, result.stderr || args.join(' '));
    return result.stdout;
  }

  async function withProcess(args, exercise) {
    const child = spawn(process.execPath, command(args), { cwd });
    const closed = once(child, 'close');
    const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
    let errors = '';
    child.stderr.setEncoding('utf8').on('data', chunk => { errors += chunk; });

    async function readLine() {
      let timer;
      try {
        const { value, done } = await Promise.race([
          lines.next(),
          new Promise((_, reject) => {
            timer = setTimeout(() => reject(new Error('No CLI output. ' + errors)), 4000);
          }),
        ]);
        assert.ok(!done, errors || 'CLI exited before emitting a line');
        return value;
      } finally {
        clearTimeout(timer);
      }
    }

    let interrupted, exit;
    try {
      await exercise(readLine);
    } finally {
      interrupted = child.kill('SIGINT');
      const fallback = setTimeout(() => child.kill('SIGKILL'), 2000);
      try {
        exit = await closed;
      } finally {
        clearTimeout(fallback);
      }
    }
    assert.ok(interrupted, 'CLI exited before Ctrl+C');
    assert.deepEqual(exit, [0, null], errors || 'CLI did not shut down cleanly');
  }

  return { cwd, install, target, run, withProcess };
}

test('queue is read-only in an empty checkout', t => {
  const { target, run } = fixture(t);
  assert.deepEqual(JSON.parse(run(['queue'])), []);
  assert.equal(fs.existsSync(path.join(target, '.local')), false);
});

test('compact reads and status options work across fresh agent sessions', t => {
  const { target, run } = fixture(t);
  const read = (...args) => JSON.parse(run(args));
  const log = logPath('lamp', target);
  assert.deepEqual(read('queue', '--summary'), { cursor: 0, items: [] });
  assert.deepEqual(read('changes', '0'), { cursor: 0, events: [] });
  assert.equal(fs.existsSync(path.join(target, '.local')), false);
  const other = '123456789abc';
  const text = 'A'.repeat(95) + '💡';
  append(log, { type: 'note', id, text: text + 'long', context: { level: '3' } });
  append(log, { type: 'note', id: other, text: 'Two' });
  const { cursor, items } = read('queue', '--summary', '--limit', '1');
  assert.equal(cursor, 2);
  assert.deepEqual(items, [{ id, status: 'queued', priority: 1, excerpt: text, shots: 0 }]);
  run(['status', id, 'required', 'Remember?', '--choice', 'Keep', '--choice', 'Reset',
    '--recommend', 'Keep for this tab', '--if-revision', '1']);
  const ask = read('show', id);
  assert.equal(ask.revision, 3);
  assert.deepEqual(ask.choices, ['Keep', 'Reset']);
  assert.equal(ask.recommend, 'Keep for this tab');
  assert.equal(read('queue', '--status', 'required')[0].id, id);
  assert.equal(read('queue', '--status', 'queued')[0].priority, 2);
  append(log, { type: 'reply', id, submission: 'aaaaaaaaaaaa', question: ask.revision, text: 'Keep' });
  assert.equal(read('show', id).latestDecision.answer, 'Keep');
  run(['status', id, 'working', 'Old', '--if-revision', '3'], { ok: false });
  run(['status', id, 'done', 'Verified', '--try', 'Reload this tab.']);
  assert.deepEqual(read('changes', String(cursor)), { cursor: 5, events: [
    { id, type: 'required' }, { id, type: 'reply' }, { id, type: 'done' },
  ] });
  append(log, { type: 'archive', id });
  const before = fs.readFileSync(log);
  assert.equal(read('show', id).try, 'Reload this tab.');
  assert.equal(read('queue', '--status', 'archived')[0].id, id);
  assert.equal(read('history', id, '--decisions')[0].question, 'Remember?');
  assert.deepEqual(read('history', id).map(r => r.type), ['note', 'required', 'reply', 'done', 'archive']);
  assert.deepEqual(read('queue', '--summary').items.map(i => i.id), [other]);
  run(['show', id], { project: 'different', ok: false });
  for (const args of [
    ['queue', '--status', 'bogus'], ['queue', '--limit', '0'], ['queue', '--limit', '1e4'],
    ['queue', '--all', '--status', 'working'], ['history', '000000000000'], ['show', id, '--all'],
    ['watch', '--summary'], ['changes', '7'], ['changes', '-1'], ['changes', 'NaN'],
    ['status', other, 'done', 'Text', '--choice', 'Choice'],
    ['status', other, 'required', 'Question', '--choice', 'Yes', '--choice', ' Yes '],
    ['status', other, 'required', 'Question', '--recommend', 'x'.repeat(241)],
    ['status', other, 'working', 'Text', '--try', 'Try'], ['status', other, 'done', 'Text', '--try', ' '],
  ]) run(args, { ok: false });
  assert.deepEqual(fs.readFileSync(log), before);
});

test('checking one result keeps archived notes out of agent output', t => {
  const { target, run } = fixture(t);
  const log = logPath('lamp', target);
  append(log, { type: 'note', id, text: 'Light', context: {} });
  append(log, { type: 'done', id, message: 'Verified' });
  const original = run(['show', id]);
  const rows = [];
  for (let i = 0; i < 100; i++) {
    const key = i.toString(16).padStart(12, '0');
    const base = { id: key, at: '2026-01-02T00:00:00+00:00' };
    rows.push({ ...base, type: 'note', text: 'Historic note ' + i, context: {} },
      { ...base, type: 'done', message: 'Verified' }, { ...base, type: 'archive' });
  }
  fs.appendFileSync(log, rows.map(row => JSON.stringify(row)).join('\n') + '\n');
  const focused = run(['show', id]);
  assert.equal(focused, original);
  const all = run(['queue', '--all']);
  assert.equal(JSON.parse(all).length, 101);
  console.log('Result check with 100 archived notes, bytes for show and queue --all:',
    Buffer.byteLength(focused), Buffer.byteLength(all));
});

test('event watching omits previous content and emits a compact change', async t => {
  const { target, withProcess } = fixture(t);
  const log = logPath('lamp', target);
  append(log, { type: 'note', id, text: 'Switch' });
  await withProcess(['watch', '--events'], async readLine => {
    assert.deepEqual(JSON.parse(await readLine()), { cursor: 1, events: [] });
    append(log, { type: 'working', id, message: 'Checking the light' });
    assert.deepEqual(JSON.parse(await readLine()), { cursor: 2, events: [{ type: 'working', id }] });
  });
});

test('watch prints changes in the pending queue until Ctrl+C', async t => {
  const { target, withProcess } = fixture(t);
  const log = logPath('lamp', target);
  await withProcess(['watch'], async readLine => {
    assert.deepEqual(JSON.parse(await readLine()), []);
    append(log, { type: 'note', id, text: 'A new note', context: {}, project: 'lamp' });
    const [item] = JSON.parse(await readLine());
    assert.equal(item.text, 'A new note');
    append(log, { type: 'done', id, message: 'Verified' });
    assert.deepEqual(JSON.parse(await readLine()), []);
  });
});

test('preview rejects private or external builds and queue rejects symlinks', t => {
  const { cwd, install, target, run } = fixture(t);
  for (const build of [target, path.join(target, '.local'), path.join(cwd, 'external')]) {
    fs.mkdirSync(build, { recursive: true });
    fs.writeFileSync(path.join(build, 'index.html'), 'private');
    run(['preview', '--build', build, '--port', '0'], { ok: false });
  }
  fs.symlinkSync(install, path.join(target, '.local/feedback'), 'dir');
  run(['queue'], { ok: false });
});

test('invalid arguments cannot update a note or open a preview', t => {
  const { target, run } = fixture(t);
  const build = path.join(target, 'dist/lamp');
  fs.mkdirSync(build, { recursive: true });
  fs.writeFileSync(path.join(build, 'index.html'), 'lamp');
  const log = logPath('lamp', target);
  append(log, { type: 'note', id, text: 'A new note', context: {}, project: 'lamp' });
  const before = fs.readFileSync(log);
  run(['queue'], { project: '../lamp', ok: false });
  run(['queue'], { root: path.join(target, 'absent'), ok: false });
  for (const args of [
    ['preview', '--port', '65536'], ['preview', '--port', 'not-a-port'],
    ['status', id, 'unknown', 'Invalid'], ['status', id, 'working', ' '],
    ['status', id, 'required', 'x'.repeat(501)], ['status', id, 'done'],
  ]) run(args, { ok: false });
  assert.deepEqual(fs.readFileSync(log), before);
});

test('the copied skill previews the target and shares its queue only with that checkout and slug', async t => {
  const { install, target, run, withProcess } = fixture(t);
  const build = path.join(target, 'public');
  fs.mkdirSync(build);
  const index = path.join(build, 'index.html');
  const original = fs.readFileSync(path.join(__dirname, '../examples/lamp/index.html'));
  fs.writeFileSync(index, original);
  assert.ok(!original.includes('/_feedback/'));

  await withProcess(['preview', '--build', 'public', '--port', '0'], async readLine => {
    const url = new URL(await readLine());
    assert.equal(url.hostname, '127.0.0.1');
    assert.equal(url.pathname, '/lamp/');
    const request = (route, options) => fetch(new URL(route, url), {
      ...options, signal: AbortSignal.timeout(3000),
    });
    const html = await (await request('/lamp/')).text();
    assert.match(html, /\/_feedback\/overlay\.js/);
    assert.deepEqual(fs.readFileSync(index), original);

    const note = { id, text: 'Remember the lamp', context: { viewport: '390x844' } };
    const result = await request('/_feedback/notes', {
      method: 'POST', headers: { 'Content-Type': 'application/json', Origin: url.origin },
      body: JSON.stringify(note),
    });
    assert.equal(result.status, 204);
    const [queued] = JSON.parse(run(['queue']));
    assert.equal(queued.id, id);
    assert.equal(queued.status, 'queued');
    assert.deepEqual(queued.context, note.context);
    assert.deepEqual(JSON.parse(run(['queue'], { root: install })), []);
    assert.deepEqual(JSON.parse(run(['queue'], { project: 'another-lamp' })), []);

    for (const [state, message] of [
      ['working', 'Verifying'], ['required', 'Which tab?'], ['done', 'Checked in two tabs'],
    ]) {
      run(['status', id, state, message]);
      const queue = await request('/_feedback/queue', { headers: { 'X-Playtest': 'lamp' } });
      const [item] = await queue.json();
      assert.equal(item.status, state);
      assert.equal(item.message, message);
      assert.ok(!('context' in item));
    }
    assert.deepEqual(JSON.parse(run(['queue'])), []);
    run(['status', id, 'working', 'Stale update'], { ok: false });
    const [closed] = JSON.parse(run(['queue', '--all']));
    assert.equal(closed.id, id);
    assert.equal(closed.status, 'done');
  });
});
