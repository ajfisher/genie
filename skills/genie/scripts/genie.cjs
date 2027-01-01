#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const { parseArgs } = require('node:util');
const { STATES, append, logPath, pending, queue } = require('./runtime/notes.cjs');
const { preview } = require('./runtime/server.cjs');

const help = `Usage: genie-agent [--root CHECKOUT] --project SLUG COMMAND

  preview [--build DIR] [--adapter FILE.js] [--port PORT]
      Serve a public build on loopback. Defaults to dist/<slug> and port 8765.
      Use port 0 for a free port. Load only trusted preview adapters.
  queue [--all]
      Print pending entries in priority order as JSON. Include filed and done
      entries with --all.
  watch
      Print a pending JSON snapshot whenever it changes, until Ctrl+C.
  status ID queued|working|required|done MESSAGE
      Update one pending note with a short visible message.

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

function watch(log) {
  let last;
  function refresh() {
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
      help: { type: 'boolean', short: 'h' },
    },
  });
  if (values.help) return console.log(help);
  const [command, id, state, message] = positionals;
  if (!values.project || !['queue', 'status', 'watch', 'preview'].includes(command)) {
    throw new Error(help);
  }
  if (positionals.length !== (command === 'status' ? 4 : 1) ||
      (command !== 'queue' && values.all) ||
      (command !== 'preview' && ['build', 'adapter', 'port'].some(key => key in values))) {
    throw new Error('Unexpected or missing arguments. Use --help for examples.');
  }
  const root = fs.realpathSync(values.root ?? process.cwd());
  if (!fs.statSync(root).isDirectory()) throw new Error('The target must be a directory');
  const log = logPath(values.project, root);
  if (command === 'queue') {
    console.log(JSON.stringify([...(values.all ? queue(log) : pending(log)).values()]));
  } else if (command === 'watch') {
    watch(log);
  } else if (command === 'status') {
    if (!STATES.includes(state)) throw new Error('Use queued, working, required or done');
    if (!message.trim() || [...message].length > 500) {
      throw new Error('Supply 1–500 characters of status text');
    }
    append(log, { type: state, id, message: message.trim() });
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
