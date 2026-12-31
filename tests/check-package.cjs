'use strict';

// Test the real installed executable outside the checkout with only Node on PATH.
const assert = require('node:assert/strict');
const { execFileSync, spawn } = require('node:child_process');
const { once } = require('node:events');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createInterface } = require('node:readline');

const expected = [
  'package.json', 'README.md', 'examples/lamp/index.html', 'examples/lamp/genie.svg',
  'examples/lamp.adapter.js',
  'skills/genie/SKILL.md', 'skills/genie/agents/openai.yaml', 'skills/genie/scripts/genie.cjs',
  ...['notes.cjs', 'server.cjs', 'live.cjs', 'overlay.js'].map(n => 'skills/genie/scripts/runtime/' + n),
].sort();

function npm(cwd, ...args) {
  return execFileSync('npm', [...args, '--offline', '--ignore-scripts', '--no-audit', '--no-fund'], {
    encoding: 'utf8', cwd, timeout: 10000,
  });
}

async function exercise(tmp) {
  const [packed] = JSON.parse(npm(path.resolve(__dirname, '..'), 'pack', '--json', '--pack-destination', tmp));
  assert.deepEqual(packed.files.map(file => file.path).sort(), expected);
  const cwd = path.join(tmp, 'consumer app');
  fs.mkdirSync(cwd);
  fs.writeFileSync(path.join(cwd, 'package.json'), '{"private":true}');
  npm(cwd, 'install', '--no-save', path.join(tmp, packed.filename));
  const installed = path.join(cwd, 'node_modules', packed.name);
  const command = path.join(cwd, 'node_modules/.bin/genie-agent');
  const bin = path.join(tmp, 'only-node');
  fs.mkdirSync(bin);
  fs.symlinkSync(process.execPath, path.join(bin, 'node'));
  const options = { cwd, env: { PATH: bin } };
  const args = ['--project', 'lamp'];
  const cli = (...rest) => execFileSync(command, [...args, ...rest], {
    ...options, timeout: 4000, encoding: 'utf8',
  });
  assert.deepEqual(JSON.parse(cli('queue')), []);
  assert.equal(fs.existsSync(path.join(cwd, '.local')), false);

  const build = path.join(cwd, 'public');
  const index = path.join(build, 'index.html');
  const original = fs.readFileSync(path.join(installed, 'examples/lamp/index.html'));
  fs.cpSync(path.join(installed, 'examples/lamp'), build, { recursive: true });
  const child = spawn(command, [...args, 'preview', '--build', 'public', '--port', '0'],
    { ...options, stdio: ['ignore', 'pipe', 'inherit'] });
  const closed = once(child, 'close');
  const lines = createInterface({ input: child.stdout });
  let exit;
  try {
    const [address] = await Promise.race([
      once(lines, 'line', { signal: AbortSignal.timeout(4000) }),
      closed.then(() => { throw new Error('Installed command exited before startup'); }),
    ]);
    const url = new URL(address);
    assert.equal(url.hostname, '127.0.0.1');
    assert.equal(url.pathname, '/lamp/');
    const get = (route, opts) => fetch(new URL(route, url), { signal: AbortSignal.timeout(3500), ...opts });
    const redirect = await get('/lamp?mode=test', { redirect: 'manual' });
    assert.equal(redirect.headers.get('location'), '/lamp/?mode=test');
    assert.match(await (await get('/lamp/')).text(), /\/_feedback\/overlay\.js/);
    const mark = await get('genie.svg');
    assert.equal(mark.status, 200);
    assert.equal(mark.headers.get('content-type'), 'image/svg+xml');
    assert.equal(await mark.text(), fs.readFileSync(path.join(build, 'genie.svg'), 'utf8'));
    const id = '0123456789ab';
    const response = await get('/_feedback/notes', {
      method: 'POST', headers: { 'Content-Type': 'application/json', Origin: url.origin },
      body: JSON.stringify({ id, text: 'Keep the lamp lit', context: {} }),
    });
    assert.equal(response.status, 204);
    assert.equal(JSON.parse(cli('queue'))[0].id, id);
    cli('status', id, 'done', 'Verified offline.');
    assert.equal(JSON.parse(cli('queue', '--all'))[0].status, 'done');
    assert.ok(fs.existsSync(path.join(cwd, '.local/feedback/lamp.jsonl')));
    assert.equal(fs.existsSync(path.join(installed, '.local')), false);
    assert.deepEqual(fs.readFileSync(index), original);
  } finally {
    child.kill('SIGINT');
    const timer = setTimeout(() => child.kill('SIGKILL'), 3000);
    try {
      exit = await closed;
    } finally {
      clearTimeout(timer);
      lines.close();
    }
  }
  assert.deepEqual(exit, [0, null]);
  console.log('Checked', expected.length, 'files, offline install and Node-only preview, queue, status and shutdown.');
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'genie-pack-'));
exercise(tmp).finally(() => fs.rmSync(tmp, { recursive: true, force: true })).catch(error => {
  console.error(error);
  process.exitCode = 1;
});
