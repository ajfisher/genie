#!/usr/bin/env node
'use strict';

// One implementation for the standalone skill and the local npm package.
const { spawn } = require('node:child_process');
const path = require('node:path');
const cli = path.join(__dirname, '..', 'skills', 'genie', 'scripts', 'genie.py');
const child = spawn('python3', ['-IB', cli, ...process.argv.slice(2)], { stdio: 'inherit' });

for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
  process.on(signal, () => {
    if (child.exitCode === null && child.signalCode === null) child.kill(signal);
  });
}
child.once('error', (error) => {
  console.error('Cannot start Genie. Check that python3 (3.10+) is on PATH.', error.message);
  process.exitCode = 1;
});
child.once('exit', (code, signal) => {
  if (signal) {
    process.removeAllListeners(signal);
    process.kill(process.pid, signal);
  } else {
    process.exitCode = code;
  }
});
