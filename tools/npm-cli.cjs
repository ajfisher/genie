#!/usr/bin/env node
'use strict';

// Only the npm distribution includes the editable example and installer.
// The copied skill runs the same preview and queue commands without this file.
const fs = require('node:fs');
const path = require('node:path');
const { main, help, report } = require('../skills/genie/scripts/genie.cjs');

function initDemo() {
  const target = 'genie-demo';
  try {
    fs.mkdirSync(target);
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
    throw new Error('genie-demo already exists. Your files have been left untouched.');
  }
  fs.mkdirSync(path.join(target, 'public'));
  for (const file of ['index.html', 'genie.svg']) {
    fs.copyFileSync(path.join(__dirname, '../examples/lamp', file),
      path.join(target, 'public', file), fs.constants.COPYFILE_EXCL);
  }
  fs.copyFileSync(path.join(__dirname, '../examples/lamp.adapter.js'),
    path.join(target, 'lamp.adapter.js'), fs.constants.COPYFILE_EXCL);
  console.log('Created genie-demo/. Run npx @ajfisher/genie demo here to preview it.');
}

async function run(args) {
  const [command] = args;
  if (!command || command === '--help' || command === '-h') {
    console.log(help + `

Additional commands in @ajfisher/genie
  init-demo       Create an editable lamp in a new genie-demo/ here.
  demo            Preview that lamp on a free port. Its project slug is lamp.
  install-skill   Install the Genie skill in CODEX_HOME (default ~/.codex).
  --version       Print the installed npm version.`);
    return;
  }
  if (!['init-demo', 'demo', 'install-skill', '--version'].includes(command)) return main(args);
  if (args.length !== 1) throw new Error(command + ' takes no additional arguments.');
  if (command === '--version') return console.log(require('../package.json').version);
  if (command === 'install-skill') return require('./install-skill.cjs').install();
  if (command === 'init-demo') return initDemo();
  if (!fs.existsSync('genie-demo/public/index.html')) {
    throw new Error('First run npx @ajfisher/genie init-demo in this directory.');
  }
  return main(['--project', 'lamp', 'preview', '--build', 'genie-demo/public',
    '--adapter', 'genie-demo/lamp.adapter.js', '--port', '0']);
}

run(process.argv.slice(2)).catch(report);
