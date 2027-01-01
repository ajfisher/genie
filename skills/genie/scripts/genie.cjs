#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const { parseArgs } = require('node:util');
const { STATES, append, logPath, pending, events, replay, openItems, history } = require('./runtime/notes.cjs');
const { preview } = require('./runtime/server.cjs');

const help = `Usage: genie-agent [--root CHECKOUT] --project SLUG COMMAND

  preview [--build DIR] [--adapter FILE.js] [--port PORT]
      Serve a public build on loopback. Defaults to dist/<slug> and port 8765.
      Use port 0 for a free port. Load only trusted preview adapters.
  queue [--all | --status STATE] [--limit N] [--summary]
      Print pending entries in priority order. --summary returns a cursor
      and short items. --all includes done and archived entries.
  show ID                         Read one current note, including its revision.
  history ID [--decisions]        Read events or just answered questions.
  changes CURSOR                  List compact events since a summary cursor.
  watch [--events]                Print pending snapshots or new events until Ctrl+C.
  status ID queued|working|required|done MESSAGE [--if-revision N]
      With required, add [--choice LABEL ...] [--recommend REASON].
      With done, add [--try PROMPT] to request a tester's judgement.

The target checkout defaults to the current directory. Use the same checkout
and lowercase project slug for the preview and queue.`;

function report(error) {
  console.error('Genie:', error.message);
  process.exitCode = 1;
}

function onStop(stop) {
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
}

function number(value, minimum) {
  if (!/^[0-9]+$/.test(value) || !Number.isSafeInteger(Number(value)) || Number(value) < minimum) {
    throw new Error('Expected an integer of at least ' + minimum);
  }
  return Number(value);
}

function changes(rows, cursor) {
  if (cursor > rows.length) throw new Error('Cursor past end of log. Read a new summary.');
  return { cursor: rows.length, events: rows.slice(cursor).map(({ id, type, target, after }) =>
    ({ id, type, target, after })) };
}

function watch(log, incremental) {
  let last;
  function refresh() {
    if (incremental) {
      const rows = events(log);
      if (last !== rows.length) console.log(JSON.stringify(changes(rows, last ?? rows.length)));
      last = rows.length;
      return;
    }
    const snapshot = JSON.stringify([...pending(log).values()]);
    if (snapshot !== last) console.log(snapshot);
    last = snapshot;
  }
  refresh();
  const timer = setInterval(() => {
    try {
      refresh();
    } catch (error) {
      clearInterval(timer);
      report(error);
    }
  }, 1000);
  onStop(() => clearInterval(timer));
}

function list(rows, options) {
  const { status, all, summary, limit } = options;
  if (status !== undefined && (all || ![...STATES, 'archived'].includes(status))) {
    throw new Error('Choose one valid --status or --all');
  }
  const items = replay(rows);
  const open = openItems(items);
  let result = [...(all || status === 'done' || status === 'archived' ? items : open).values()];
  if (status) result = result.filter(item => item.status === status);
  if (limit !== undefined) result = result.slice(0, number(limit, 1));
  if (!summary) return result;
  return { cursor: rows.length, items: result.map(item => ({
    id: item.id, status: item.status, priority: open.get(item.id)?.priority,
    excerpt: Array.from(item.text).slice(0, 96).join(''), shots: item.shots?.length ?? 0,
  })) };
}

function short(value, limit) {
  const text = value.trim();
  if (!text || !text.isWellFormed() || [...text].length > limit) {
    throw new Error('Supply 1–' + limit + ' characters of text');
  }
  return text;
}

function statusEvent(id, type, message, values) {
  if (!STATES.includes(type)) throw new Error('Use queued, working, required or done');
  const row = { type, id, message: short(message, 500) };
  if (values['if-revision'] !== undefined) row.expected = number(values['if-revision'], 1);
  if (values.choice || values.recommend !== undefined) {
    if (type !== 'required') throw new Error('Choices and recommendations require a question');
    if (values.choice) {
      const choices = values.choice.map(label => short(label, 80));
      if (choices.length > 4 || new Set(choices).size !== choices.length) {
        throw new Error('Use up to four distinct choices');
      }
      row.choices = choices;
    }
    if (values.recommend !== undefined) row.recommend = short(values.recommend, 240);
  }
  if (values.try !== undefined) {
    if (type !== 'done') throw new Error('Use --try with done');
    row.try = short(values.try, 240);
  }
  return row;
}

const commands = new Map([
  ['preview', [1, 'build', 'adapter', 'port']],
  ['queue', [1, 'all', 'summary', 'limit', 'status']],
  ['show', [2]],
  ['history', [2, 'decisions']],
  ['changes', [2]],
  ['watch', [1, 'events']],
  ['status', [4, 'choice', 'recommend', 'try', 'if-revision']],
]);

async function main(args) {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      root: { type: 'string' },
      project: { type: 'string' },
      build: { type: 'string' },
      adapter: { type: 'string' },
      port: { type: 'string' },
      all: { type: 'boolean' },
      summary: { type: 'boolean' },
      status: { type: 'string' },
      limit: { type: 'string' },
      events: { type: 'boolean' },
      decisions: { type: 'boolean' },
      choice: { type: 'string', multiple: true },
      recommend: { type: 'string' },
      try: { type: 'string' },
      'if-revision': { type: 'string' },
      help: { type: 'boolean', short: 'h' },
    },
  });
  if (values.help) return console.log(help);
  const [command, id, state, message] = positionals;
  if (!values.project || !commands.has(command)) throw new Error(help);
  const [count, ...allowed] = commands.get(command);
  if (positionals.length !== count ||
      Object.keys(values).some(key => !['root', 'project', ...allowed].includes(key))) {
    throw new Error('Unexpected or missing arguments. Use --help for examples.');
  }
  const root = fs.realpathSync(values.root ?? process.cwd());
  if (!fs.statSync(root).isDirectory()) throw new Error('The target must be a directory');
  const log = logPath(values.project, root);
  if (command === 'queue') {
    console.log(JSON.stringify(list(events(log), values)));
  } else if (command === 'show') {
    const items = replay(events(log), { revisions: true });
    if (!items.has(id)) throw new Error('Unknown note ID');
    console.log(JSON.stringify(openItems(items).get(id) ?? items.get(id)));
  } else if (command === 'history') {
    console.log(JSON.stringify(history(events(log), id, values.decisions)));
  } else if (command === 'changes') {
    console.log(JSON.stringify(changes(events(log), number(id, 0))));
  } else if (command === 'watch') {
    watch(log, values.events);
  } else if (command === 'status') {
    append(log, statusEvent(id, state, message, values));
    console.log(id, state);
  } else {
    const { project, build, adapter, port = '8765' } = values;
    if (!/^\d+$/.test(port) || Number(port) > 65535) {
      throw new Error('Port must be between 0 and 65535');
    }
    const server = await preview({ project, root, build, adapter, port: Number(port) });
    onStop(() => {
      server.close();
      server.closeAllConnections();
    });
    console.log(`http://${server.authority}/${project}/`);
  }
}

module.exports = { main, help, report };
if (require.main === module) main(process.argv.slice(2)).catch(report);
