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
  'examples/lamp.adapter.js', 'LICENSE', 'docs/CONTRACT.md', 'docs/WORKFLOW.md',
  'tools/npm-cli.cjs', 'tools/install-skill.cjs',
  'skills/genie/SKILL.md', 'skills/genie/agents/openai.yaml', 'skills/genie/scripts/genie.cjs',
  ...['notes.cjs', 'server.cjs', 'live.cjs', 'overlay.js'].map(n => 'skills/genie/scripts/runtime/' + n),
].sort();

function npm(cwd, ...args) {
  return execFileSync('npm', ['--offline', '--ignore-scripts', '--no-audit', '--no-fund', ...args], {
    encoding: 'utf8', cwd, timeout: 10000,
  });
}

async function exercise(tmp) {
  const [packed] = JSON.parse(npm(path.resolve(__dirname, '..'), 'pack', '--json', '--pack-destination', tmp));
  assert.equal(packed.name, '@ajfisher/genie');
  assert.equal(packed.version, require('../package.json').version);
  assert.equal(packed.filename, 'ajfisher-genie-' + packed.version + '.tgz');
  assert.deepEqual(packed.files.map(file => file.path).sort(), expected);
  const cwd = path.join(tmp, 'consumer app');
  fs.mkdirSync(cwd);
  fs.writeFileSync(path.join(cwd, 'package.json'), '{"private":true}');
  npm(cwd, 'install', '--save-dev', path.join(tmp, packed.filename));
  assert.equal(npm(cwd, 'exec', '--', packed.name, '--version').trim(), packed.version);
  console.log('Installed', packed.id, 'and verified scoped npm exec outside the checkout.');
  const installed = path.join(cwd, 'node_modules', packed.name);
  const command = path.join(cwd, 'node_modules/.bin/genie-agent');
  const bin = path.join(tmp, 'only-node');
  fs.mkdirSync(bin);
  fs.symlinkSync(process.execPath, path.join(bin, 'node'));
  const home = path.join(tmp, 'temporary Codex home');
  const options = { cwd, env: { PATH: bin, HOME: tmp, CODEX_HOME: home } };
  const run = (...args) => execFileSync(command, args, {
    ...options, timeout: 4000, encoding: 'utf8', stdio: 'pipe',
  });
  assert.match(run('--help'), /init-demo/);
  assert.equal(fs.existsSync(home), false);
  run('install-skill');
  const skill = path.join(home, 'skills/genie/scripts/genie.cjs');
  assert.deepEqual(JSON.parse(execFileSync(process.execPath,
    [skill, '--project', 'lamp', 'queue'], options)), []);
  assert.throws(() => run('install-skill'), /Already exists/);
  const args = ['--project', 'lamp'];
  const cli = (...rest) => run(...args, ...rest);
  assert.deepEqual(JSON.parse(cli('queue')), []);
  assert.equal(fs.existsSync(path.join(cwd, '.local')), false);

  assert.throws(() => run('init-demo', '--bad-flag'), /no additional arguments/);
  assert.throws(() => run('demo'), /init-demo/);
  run('init-demo');
  const build = path.join(cwd, 'genie-demo/public');
  const index = path.join(build, 'index.html');
  assert.deepEqual(fs.readFileSync(index), fs.readFileSync(path.join(installed, 'examples/lamp/index.html')));
  fs.appendFileSync(index, '\n<!-- A change in the consumer app -->');
  const original = fs.readFileSync(index);
  assert.throws(() => run('init-demo'), /already exists/);
  const child = spawn(command, ['demo'],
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
    assert.match(await (await get('/lamp/')).text(), /A change in the consumer app/);
    assert.equal((await get('/_feedback/adapter.js')).status, 200);
    assert.equal((await get('lamp.adapter.js')).status, 404);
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
    execFileSync(process.execPath, [skill, ...args, 'status', id, 'working', 'Verifying.'], options);
    assert.equal(JSON.parse(cli('queue'))[0].status, 'working');
    cli('status', id, 'required', 'Reset on close?', '--choice', 'Reset', '--choice', 'Remember');
    const note = JSON.parse(cli('show', id));
    const reply = await get('/_feedback/replies', {
      method: 'POST', headers: { 'Content-Type': 'application/json', Origin: url.origin },
      body: JSON.stringify({ id, submission: 'aaaaaaaaaaaa', question: note.revision, text: 'Reset' }),
    });
    assert.equal(reply.status, 204);
    const decisions = JSON.parse(execFileSync(process.execPath,
      [skill, ...args, 'history', id, '--decisions'], options));
    assert.equal(decisions[0].answer, 'Reset');
    assert.equal(JSON.parse(cli('queue', '--summary')).items[0].status, 'queued');
    cli('status', id, 'done', 'Verified offline.', '--try', 'Close and return.');
    assert.equal(JSON.parse(cli('show', id)).try, 'Close and return.');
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
  if (process.argv.includes('--save')) {
    const folder = path.resolve(__dirname, '../.local/packages');
    fs.mkdirSync(folder, { recursive: true });
    const target = path.join(folder, packed.filename);
    fs.copyFileSync(path.join(tmp, packed.filename), target);
    console.log('Saved tested tarball', path.relative(process.cwd(), target), packed.integrity);
  }
  console.log('Checked', expected.length, 'files, offline install and Node-only preview, queue, status and shutdown.');
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'genie-pack-'));
exercise(tmp).finally(() => fs.rmSync(tmp, { recursive: true, force: true })).catch(error => {
  console.error(error);
  process.exitCode = 1;
});
