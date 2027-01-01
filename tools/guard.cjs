'use strict';

// Run a single test job. Track both its process group and children such as
// Chrome that create their own groups. Only use this for finite checks.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync, spawnSync, spawn } = require('node:child_process');
const { performance } = require('node:perf_hooks');
const { setTimeout: delay } = require('node:timers/promises');

const [mode, executable, ...args] = process.argv.slice(2);
const lock = path.join(os.tmpdir(), 'ajf-experiments-worker.lock');
const MiB = 1024; // ps reports RSS in KiB.
const ceiling = 4096 * MiB;

function table() {
  const output = execFileSync('ps', ['-axo', 'pid=,ppid=,pgid=,rss=,%cpu=,command='], {
    encoding: 'utf8', maxBuffer: 16 * 1024 * 1024, env: { ...process.env, LC_ALL: 'C' },
  });
  return output.trim().split('\n').map(line => {
    const [pid, ppid, group, rss, cpu] = line.trim().split(/\s+/, 5).map(Number);
    return { pid, ppid, group, rss, cpu, line };
  });
}

async function guard() {
  if (!['focused', 'build'].includes(mode) || !executable) {
    throw new Error('Usage: node tools/guard.cjs focused|build command [args ...]');
  }
  // The host's lock command acquires a BSD lock on our inherited descriptor.
  // Holding that descriptor keeps the job serial with older collection tools.
  const { O_RDWR, O_CREAT, O_NOFOLLOW } = fs.constants;
  const fd = fs.openSync(lock, O_RDWR | O_CREAT | O_NOFOLLOW, 0o600);
  try {
    const stat = fs.fstatSync(fd);
    if (!stat.isFile() || stat.uid !== process.getuid() || stat.nlink !== 1) {
      throw new Error('Expected an owned regular worker lock');
    }
    const mac = process.platform === 'darwin';
    const helper = mac ? 'lockf' : 'flock';
    const held = spawnSync(helper, [mac ? '-t' : '-w', '60', '3'], {
      stdio: ['ignore', 'ignore', 'inherit', fd],
    });
    if (held.error) throw held.error;
    if (held.status !== 0) throw new Error('Could not acquire the shared worker lock with ' + helper);
    const last = new Set(fs.readFileSync(fd, 'utf8').trim().split(/\s+/).filter(Boolean).map(Number));
    const active = table().find(p => last.has(p.pid) || last.has(p.group) ||
      (/chrome/i.test(p.line) && p.line.includes('--genie-worker')));
    if (active) throw new Error('Previous worker still active. Check PID ' + active.pid);
    return await run(fd);
  } finally {
    fs.closeSync(fd);
  }
}

async function run(fd) {
  const child = spawn(executable, args, { detached: true, stdio: ['ignore', 'pipe', 'pipe'] });
  let finished = false;
  const result = new Promise(resolve => {
    child.once('error', error => {
      console.error(error.message);
      finished = true;
      resolve(1);
    });
    child.once('exit', (code, signal) => {
      finished = true;
      if (signal) console.error('Worker terminated by', signal);
      resolve(code ?? 1);
    });
  });
  if (!child.pid) return result;

  const groups = new Set([child.pid]);
  const known = new Set([child.pid]);
  let workers = [];
  function sample() {
    const all = table();
    let size;
    do {
      size = known.size;
      for (const { pid, ppid, group } of all) {
        if (known.has(pid) || known.has(ppid) || groups.has(group)) {
          known.add(pid);
          if (pid === group) groups.add(group);
        }
      }
    } while (known.size > size);
    workers = all.filter(p => known.has(p.pid));
    // Preserve ownership evidence if the guard itself is interrupted.
    fs.ftruncateSync(fd, 0);
    fs.writeSync(fd, [...known].join(' '), 0, 'utf8');
    return workers;
  }

  function stop() {
    for (const pid of [...Array.from(groups, g => -g), ...workers.map(p => p.pid)]) {
      try {
        process.kill(pid, 'SIGKILL');
      } catch (error) {
        if (error.code !== 'ESRCH') console.error(error.message);
      }
    }
  }

  let lastOutput = performance.now();
  let lastReport = lastOutput;
  let tail = '';
  let peak = 0;
  let history = [];
  let failed = false;
  function interrupt() {
    failed = true;
    stop();
  }
  process.stdout.on('error', interrupt);
  process.stderr.on('error', interrupt);
  process.on('SIGTERM', interrupt);
  process.on('SIGINT', interrupt);
  for (const stream of [child.stdout, child.stderr]) {
    stream.on('data', data => {
      lastOutput = performance.now();
      tail = (tail + data.toString()).slice(-400);
      process.stdout.write(data);
    });
  }
  console.log('Started PGID', child.pid, 'with 4096 MiB ceiling', [executable, ...args]);
  let code;
  try {
    while (!finished && !failed) {
      sample();
      const now = performance.now();
      const rss = workers.reduce((sum, p) => sum + p.rss, 0);
      const cpu = workers.reduce((sum, p) => sum + p.cpu, 0);
      peak = Math.max(peak, rss);
      history = history.filter(s => now - s.at < 1500);
      const rapid = rss > 1800 * MiB && history.some(s => rss - s.rss > 1100 * MiB);
      history.push({ at: now, rss });
      const quiet = now - lastOutput;
      if (rss > ceiling || rapid || (mode === 'focused' && quiet > 15000) ||
          (quiet > 90000 && cpu < 1)) {
        console.error('STOP PGIDs', [...groups], 'RSS', rss, 'KiB CPU', cpu, 'last output', tail);
        failed = true;
        break;
      }
      if (now - lastReport > 12000) {
        console.log('PGIDs', [...groups], 'RSS', Math.ceil(rss / MiB), 'MiB CPU', cpu,
          'last output', (quiet / 1000).toFixed(1), 'seconds ago');
        lastReport = now;
      }
      await Promise.race([result, delay(150)]);
    }
  } finally {
    if (!finished) stop();
    const timeout = setTimeout(() => {
      console.error('Worker did not exit after shutdown. Check PGIDs', [...groups]);
      child.stdout.destroy();
      child.stderr.destroy();
      child.unref();
      process.exitCode = 1;
    }, 4000);
    code = await result;
    clearTimeout(timeout);
    if (sample().length) {
      await delay(350);
      if (sample().length) {
        console.error('Cleaning up surviving workers', workers.map(p => p.pid));
        failed = true;
        stop();
        await delay(400);
        if (sample().length) throw new Error('Workers remain: ' + workers.map(p => p.pid));
      }
    }
    process.off('SIGTERM', interrupt);
    process.off('SIGINT', interrupt);
    fs.ftruncateSync(fd, 0);
    console.log('Exit', code, 'peak RSS', Math.ceil(peak / MiB), 'MiB. Verified groups',
      [...groups], 'and children exited.');
  }
  return code || Number(failed);
}

guard().then(code => { process.exitCode = code; }).catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
