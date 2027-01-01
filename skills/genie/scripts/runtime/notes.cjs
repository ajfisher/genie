'use strict';

// Keep the original JSONL format. A short lock covers replay and each append,
// never a whole debugging session. The checkout and project own all state.
const fs = require('node:fs');
const path = require('node:path');
const { performance } = require('node:perf_hooks');

const STATES = ['queued', 'working', 'required', 'done'];
const FILING = new Map([['archive', 'archived'], ['restore', 'done']]);
const TYPES = new Set(['note', 'move', 'followup', 'reply', ...FILING.keys(), ...STATES]);
const ID = /^[a-f0-9]{12}$/;
const { O_APPEND, O_CREAT, O_EXCL, O_NOFOLLOW, O_WRONLY } = fs.constants;

function invalid(message) {
  return Object.assign(new Error(message), { code: 'GENIE_INVALID' });
}

function checkPath(log) {
  const dir = path.dirname(log);
  for (const entry of [path.dirname(dir), dir, log, log.slice(0, -6)]) {
    const stat = fs.lstatSync(entry, { throwIfNoEntry: false });
    if (stat && !(entry === log ? stat.isFile() : stat.isDirectory())) {
      throw invalid('Use regular feedback files and directories without symlinks');
    }
  }
}

function logPath(project, root) {
  if (typeof project !== 'string' || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(project)) {
    throw invalid('Use a lowercase project slug such as my-app');
  }
  const log = path.join(root, '.local', 'feedback', project + '.jsonl');
  checkPath(log);
  return log;
}

function withLock(log, run) {
  const lock = log + '.lock';
  const deadline = performance.now() + 1500;
  const wait = new Int32Array(new SharedArrayBuffer(4));
  for (;;) {
    try {
      fs.mkdirSync(lock, { mode: 0o700 });
      break;
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
      if (performance.now() >= deadline) {
        throw new Error('Queue busy. Check for an active writer or a leftover .jsonl.lock directory.');
      }
      Atomics.wait(wait, 0, 0, 10);
    }
  }
  try {
    checkPath(log);
    return run();
  } finally {
    fs.rmdirSync(lock);
  }
}

function readLog(log) {
  const data = fs.existsSync(log) ? fs.readFileSync(log) : Buffer.alloc(0);
  let text;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(data);
  } catch {
    throw new Error('Invalid queue encoding. Back up the log before repair.');
  }
  const rows = [];
  for (const [index, line] of text.split('\n').entries()) {
    if (!line.trim()) continue;
    try {
      const row = JSON.parse(line);
      if (!TYPES.has(row.type) || typeof row.id !== 'string' || typeof row.at !== 'string') {
        throw new Error();
      }
      rows.push(row);
    } catch {
      throw new Error('Invalid queue row ' + (index + 1) + '. Back up the log before repair.');
    }
  }
  return { rows, separator: data.length && data.at(-1) !== 10 ? '\n' : '' };
}

function writeSynced(file, flags, data) {
  const fd = fs.openSync(file, flags | O_WRONLY | O_CREAT | O_NOFOLLOW, 0o600);
  try {
    fs.writeFileSync(fd, data);
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
}

function saveImage(log, name, image) {
  const dir = log.slice(0, -6);
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  checkPath(log);
  const file = path.join(dir, name);
  const stat = fs.lstatSync(file, { throwIfNoEntry: false });
  if (!stat) return writeSynced(file, O_EXCL, image);
  if (!stat.isFile() || !fs.readFileSync(file).equals(image)) {
    throw invalid('Attachment ID already used');
  }
}

// Validate against the history inside the lock. A retry after a lost HTTP
// response must not duplicate a note or reopen a later resolution.
function previousSubmission(rows, event) {
  const { type, id } = event;
  const index = rows.findLastIndex(row => row.id === id && row.type !== 'move');
  const latest = rows[index];
  if (!latest && type !== 'note') throw invalid('Unknown note ID');
  if (type === 'note' || type === 'followup' || type === 'reply') {
    const key = type === 'note' ? id : event.submission;
    if (typeof key !== 'string' || !ID.test(key)) throw invalid('Invalid submission ID');
    const prior = rows.find(row => (row.type === 'note' ? row.id : row.submission) === key);
    if (prior) {
      if (prior.type !== type || prior.id !== id || prior.text !== event.text ||
          prior.shot !== event.shot || prior.question !== event.question) {
        throw invalid('Submission ID already used with different content');
      }
      return prior;
    }
    if (type === 'note') return;
  }
  // The append position distinguishes repeated questions even within the same
  // second. Reordering a card does not invalidate an answer or a review.
  if ((type === 'reply' && (latest.type !== 'required' || event.question !== index + 1)) ||
      (event.expected !== undefined && event.expected !== index + 1)) {
    throw Object.assign(new Error('Note has changed. Read it again.'), { code: 'GENIE_STALE' });
  }
  const completed = latest.type === 'done' || FILING.has(latest.type);
  if (type === 'reply') {
    if (typeof event.text !== 'string' || !event.text.trim()) throw invalid('Include a reply');
  } else if (type === 'move') {
    if (id === event.target || typeof event.after !== 'boolean' ||
        !rows.some(row => row.type === 'note' && row.id === event.target)) {
      throw invalid('Invalid priority target');
    }
  } else if (type === 'followup' || FILING.has(type)) {
    if (!completed) throw invalid('Only completed notes can be filed or reopened');
    if (FILING.has(type) && (FILING.get(latest.type) ?? 'done') === FILING.get(type)) return latest;
  } else {
    if (completed) throw invalid('Only the tester can reopen a completed note');
    if (type === 'required' && !event.message?.trim()) throw invalid('Include a question');
    if (type === latest.type && (event.message ?? '') === (latest.message ?? '') &&
        event.recommend === latest.recommend &&
        JSON.stringify(event.choices) === JSON.stringify(latest.choices)) return latest;
  }
}

function append(log, event, image) {
  checkPath(log);
  if (!TYPES.has(event.type) || typeof event.id !== 'string' || !ID.test(event.id)) {
    throw invalid('Invalid event or note ID');
  }
  if (event.type !== 'note' && !fs.existsSync(log)) throw invalid('Unknown note ID');
  const dir = path.dirname(log);
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  try {
    fs.writeFileSync(path.join(dir, '.gitignore'), '*\n', { flag: 'wx', mode: 0o600 });
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
  }
  return withLock(log, () => {
    const { rows, separator } = readLog(log);
    const row = { ...event, at: new Date().toISOString().replace(/\.\d{3}Z$/, '+00:00') };
    if (image != null) {
      if (!['note', 'followup'].includes(row.type)) throw invalid('Invalid attachment');
      row.shot = (row.type === 'note' ? row.id : row.submission) + '.jpg';
    }
    const prior = previousSubmission(rows, row);
    if (prior) return prior;
    delete row.expected;
    if (image != null) saveImage(log, row.shot, image);
    writeSynced(log, O_APPEND, separator + JSON.stringify(row) + '\n');
    return row;
  });
}

function events(log) {
  checkPath(log);
  if (!fs.existsSync(log)) return [];
  return withLock(log, () => readLog(log).rows);
}

function decision(rows, reply) {
  const ask = rows[reply.question - 1];
  if (ask?.type !== 'required' || ask.id !== reply.id) throw new Error('Invalid reply reference');
  return { question: ask.message, choices: ask.choices, recommend: ask.recommend,
    answer: reply.text, at: reply.at };
}

function history(rows, id, decisionsOnly = false) {
  const matches = rows.filter(row => row.id === id);
  if (matches[0]?.type !== 'note') throw invalid('Unknown note ID');
  return decisionsOnly
    ? matches.filter(row => row.type === 'reply').map(row => decision(rows, row))
    : matches;
}

function replay(rows, { revisions = false } = {}) {
  const items = new Map();
  const order = [];
  for (const [index, row] of rows.entries()) {
    const { type, id, at } = row;
    if (type === 'note') {
      items.set(id, { ...row, status: 'queued', message: '', updated: at });
      order.push(id);
    }
    const item = items.get(id);
    if (!item) throw new Error('Queue event references a missing note');
    if (type === 'move') {
      if (id === row.target || !items.has(row.target)) throw new Error('Invalid queue order');
      order.splice(order.indexOf(id), 1);
      order.splice(order.indexOf(row.target) + Number(row.after), 0, id);
      continue;
    }
    item.updated = at;
    if (revisions) item.revision = index + 1;
    if (item.status === 'required') {
      delete item.choices;
      delete item.recommend;
    }
    if (type === 'reply') {
      item.latestDecision = decision(rows, row);
      item.status = 'queued';
      item.message = 'Answered';
    } else if (type === 'followup') {
      delete item.try;
      item.text += '\n\nFollow-up · ' + row.text;
      Object.assign(item, { status: 'queued', message: 'Reopened',
        context: row.context, dictated: row.dictated });
    } else if (FILING.has(type)) {
      item.status = FILING.get(type);
    } else if (STATES.includes(type)) {
      item.status = type;
      item.message = row.message ?? '';
      if (type === 'required') {
        if (row.choices) item.choices = row.choices;
        if (row.recommend) item.recommend = row.recommend;
      }
      if (type === 'done' && row.try) item.try = row.try;
    }
    if (row.shot) (item.shots ??= []).push(row.shot);
  }
  return new Map(order.map(id => [id, items.get(id)]));
}

function queue(log) {
  return replay(events(log));
}

function openItems(items) {
  const open = new Map();
  for (const [id, item] of items) {
    if (!['done', 'archived'].includes(item.status)) {
      open.set(id, { ...item, priority: open.size + 1 });
    }
  }
  return open;
}

function pending(log) {
  return openItems(queue(log));
}

module.exports = { STATES, logPath, checkPath, append, events, history, replay, openItems, queue, pending };
