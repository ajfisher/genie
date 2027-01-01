'use strict';

const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');

test('the installed skill works with only Node and a reinstall preserves edits', t => {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'genie-install-'));
  t.after(() => fs.rmSync(cwd, { recursive: true, force: true }));
  const home = path.join(cwd, 'temporary home');
  const env = { HOME: cwd, CODEX_HOME: '~/temporary home', PATH: cwd };
  fs.symlinkSync(process.execPath, path.join(cwd, 'node'));
  const run = (...args) => execFileSync('node', args, {
    env, cwd, encoding: 'utf8', timeout: 4000, stdio: 'pipe',
  });
  const installer = path.resolve(__dirname, '../tools/install-skill.cjs');
  run(installer);
  const skill = path.join(home, 'skills/genie');
  assert.ok(fs.statSync(path.join(skill, 'agents/openai.yaml')).isFile());
  const instructions = path.join(skill, 'SKILL.md');
  assert.ok(fs.readFileSync(instructions, 'utf8').includes('scripts/genie.cjs'));
  const cli = path.join(skill, 'scripts/genie.cjs');
  assert.deepEqual(JSON.parse(run(cli, '--project', 'lamp', 'queue')), []);
  fs.writeFileSync(instructions, 'local edits');
  assert.throws(() => run(installer), /Already exists/);
  assert.equal(fs.readFileSync(instructions, 'utf8'), 'local edits');
});
