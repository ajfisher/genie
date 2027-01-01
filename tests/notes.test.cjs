'use strict';

const assert = require('node:assert/strict');
const { execFile } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { promisify } = require('node:util');
const runtime = require.resolve('../skills/genie/scripts/runtime/notes.cjs');
const { append, logPath, queue, pending, events, history, replay } = require(runtime);

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'genie-log-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  return logPath('lamp', root);
}

test('an answer belongs to one question and survives another pass', t => {
  const log = fixture(t);
  const id = '0123456789ab', other = '000000000001';
  const ask = { type: 'required', id, message: 'Reset?', choices: ['Yes', 'No'], recommend: 'Yes' };
  const current = () => replay(events(log), { revisions: true }).get(id);
  const stale = { code: 'GENIE_STALE' };
  append(log, { type: 'note', id, text: 'Switch', context: { lit: 'true' } }, Buffer.from('scene'));
  append(log, { type: 'note', id: other, text: 'Second' });
  append(log, ask);
  append(log, ask);
  assert.equal(current().revision, 3);
  append(log, { ...ask, choices: ['Reset', 'Keep'] });
  assert.equal(current().revision, 4);
  append(log, { type: 'move', id, target: other, after: true });
  const reply = { type: 'reply', id, submission: 'aaaaaaaaaaaa', question: 4, text: 'Keep' };
  assert.throws(() => append(log, { ...reply, question: 3 }), stale);
  assert.throws(() => append(log, { ...reply, submission: other }), /already used/);
  append(log, reply);
  assert.throws(() => append(log, { type: 'done', id, expected: 4 }), stale);
  const item = pending(log).get(id);
  assert.equal(item.status, 'queued');
  assert.equal(item.priority, 2);
  assert.equal(item.text, 'Switch');
  assert.deepEqual(item.context, { lit: 'true' });
  assert.deepEqual(item.shots, [id + '.jpg']);
  assert.equal(item.latestDecision.answer, 'Keep');
  assert.equal(item.choices, undefined);
  assert.equal(item.recommend, undefined);
  append(log, { type: 'working', id, expected: current().revision });
  append(log, ask);
  const next = current().revision;
  append(log, reply);
  assert.equal(current().revision, next);
  assert.throws(() => append(log, { ...reply, question: next }), /already used/);
  assert.throws(() => append(log, { ...reply, submission: 'cccccccccccc' }), stale);
  append(log, { ...reply, question: next, text: 'Only tomorrow', submission: 'bbbbbbbbbbbb' });
  append(log, { type: 'done', id, message: 'Fixed', try: 'Test the switch' });
  const done = current().revision;
  append(log, { type: 'archive', id, expected: done });
  append(log, { type: 'restore', id });
  assert.equal(current().try, 'Test the switch');
  const follow = { type: 'followup', id, submission: 'cccccccccccc', text: 'Again' };
  assert.throws(() => append(log, { ...follow, expected: done }), stale);
  append(log, { ...follow, expected: current().revision });
  assert.equal(current().try, undefined);
  const rows = events(log);
  const decisions = history(rows, id, true);
  assert.deepEqual(decisions.map(d => d.answer), ['Keep', 'Only tomorrow']);
  assert.deepEqual(decisions[0].choices, ['Reset', 'Keep']);
  assert.equal(decisions[1].recommend, 'Yes');
  assert.deepEqual(history(rows, other, true), []);
  assert.ok(history(rows, id).every(row => row.id === id && !('expected' in row)));
  assert.throws(() => history(rows, '000000000000'), /Unknown/);
});

test('legacy event history survives an append without a migration', t => {
  const log = fixture(t);
  const id = '0000000000ab', other = '0000000000cd';
  const rows = [
    { type: 'note', id, text: 'A light 💡', project: 'lamp', dictated: true,
      context: { seed: '0' }, shot: id + '.jpg' },
    { type: 'note', id: other, text: 'Other', project: 'lamp', dictated: false, context: {} },
    { type: 'move', id: other, target: id, after: false },
    { type: 'working', id, message: 'Looking' },
    { type: 'done', id, message: 'Checked' },
    { type: 'archive', id },
    { type: 'followup', id, submission: '0000000000ef', text: 'Still flickers.',
      context: { lit: 'true' }, dictated: false, shot: '0000000000ef.jpg' },
    { type: 'required', id: other, message: 'Which tab?' },
  ];
  const original = rows.map((event, i) =>
    JSON.stringify({ ...event, at: '2026-01-01T09:00:0' + i + '+00:00' }) + '\n').join('');
  fs.mkdirSync(path.dirname(log), { recursive: true });
  fs.writeFileSync(log, original);
  const [first, second] = pending(log).values();
  assert.deepEqual([first.id, first.status, second.id, second.priority], [other, 'required', id, 2]);
  assert.equal(second.text, 'A light 💡\n\nFollow-up · Still flickers.');
  assert.equal(second.context.lit, 'true');
  assert.deepEqual(second.shots, [id + '.jpg', '0000000000ef.jpg']);
  append(log, { type: 'done', id, message: 'Verified on desktop.' });
  assert.equal(queue(log).get(id).status, 'done');
  assert.equal(pending(log).size, 1);
  assert.ok(fs.readFileSync(log, 'utf8').startsWith(original));
});

test('two writers retrying one submission produce one row and retain distinct notes', async t => {
  const log = fixture(t);
  const write = promisify(execFile);
  const submit = `
    const [runtime, log, suffix] = process.argv.slice(1);
    const { append } = require(runtime);
    for (let i = 0; i < 5; ++i) {
      const id = (i === 0 ? '0' : i + suffix).padStart(12, '0');
      append(log, { type: 'note', id, project: 'lamp', text: 'First ' + id, context: {} });
    }
  `;
  const results = await Promise.allSettled(['a', 'b'].map(suffix =>
    write(process.execPath, ['-e', submit, runtime, log, suffix], { timeout: 5000 })));
  for (const result of results) if (result.status === 'rejected') throw result.reason;
  assert.equal(queue(log).size, 9);
  assert.equal(fs.readFileSync(log, 'utf8').trim().split('\n').length, 9);
  assert.equal(fs.existsSync(log + '.lock'), false);
});

test('a busy queue fails closed without removing another writer’s lock', t => {
  const log = fixture(t);
  const note = { type: 'note', id: '000000000000', text: 'Light', context: {} };
  append(log, note);
  fs.mkdirSync(log + '.lock');
  assert.throws(() => append(log, { type: 'done', id: note.id }), /busy/);
  assert.ok(fs.existsSync(log + '.lock'));
  fs.rmdirSync(log + '.lock');
  assert.equal(pending(log).get(note.id).status, 'queued');
});
