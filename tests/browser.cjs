'use strict';

const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const os = require('node:os');
const { preview } = require('../skills/genie/scripts/runtime/server.cjs');
const cli = path.resolve(__dirname, '../skills/genie/scripts/genie.cjs');
const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'genie-browser-')));
function genie(...args) {
  return execFileSync(process.execPath, [cli, '--root', root, '--project', 'lamp', ...args],
    { encoding: 'utf8', timeout: 4000 });
}
const queue = () => JSON.parse(genie('queue'));

// Installed before the overlay checks support. No microphone or language pack.
function simulateSpeech() {
  class Recognition {
    static available(options) {
      return options.processLocally ? 'available' : 'unavailable';
    }
    start() {
      if (!this.processLocally) throw Error('Expected on-device recognition');
      this.onstart();
      this.onresult({ results: [[{ transcript: 'Add' }]] });
      this.onresult({ results: [[{ transcript: 'Add a dimmer' }]] });
    }
    stop() { this.onend(); }
    abort() { this.onend(); }
  }
  Recognition.prototype.processLocally = false;
  Object.defineProperty(window, 'SpeechRecognition', { value: Recognition });
}

async function exercise(page, url) {
  page.setDefaultTimeout(6500);
  await page.addInitScript(simulateSpeech);
  const overlay = page.locator('aside:has(#launch)');
  const find = (selector) => overlay.locator(selector);
  const click = (selector) => find(selector).click();
  const input = find('textarea');
  const cards = find('#items article');
  const filter = find('#filter');
  const lamp = page.locator('main button');
  const mark = page.locator('main img');
  const flameIsLit = () => mark.evaluate(async image => {
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(image, 0, 0);
    // Sample inside the sparkle, away from its outline and the moving lamp.
    return ctx.getImageData(canvas.width * .78, canvas.height * .26, 1, 1).data[3] > 240;
  });
  const original = 'Remember the light after refresh.';
  const typed = cards.filter({ hasText: original });
  const index = path.join(root, 'public', 'index.html');
  const html = fs.readFileSync(index);

  await page.goto(url);
  await find('#launch').waitFor();
  assert.equal(await lamp.getAttribute('aria-pressed'), 'false');
  assert.equal(await flameIsLit(), false);
  await page.keyboard.press('n');
  await input.pressSequentially(original);
  await input.press('Escape');
  assert.equal(await find('#caption').innerText(), 'Draft');
  await lamp.click();
  assert.equal(await flameIsLit(), true);
  await click('#launch');
  assert.equal(await input.inputValue(), original);
  await click('#snapshot');
  await find('#picture img').waitFor();
  await click('#detach');
  assert.ok(await find('#picture').isHidden());
  await click('#snapshot');
  await find('#picture img').waitFor();
  console.log('Resumed a mobile draft and recaptured the lit lamp.');

  let submission;
  await page.route('**/_feedback/notes', (route) => {
    submission = route.request().postDataJSON().id;
    return route.abort();
  }, { times: 1 });
  await input.press('Control+Enter');
  await find('#status[data-error]').waitFor();
  assert.equal(await input.inputValue(), original);
  assert.ok(await find('#picture img').isVisible());
  assert.deepEqual(queue(), []);
  await input.press('Meta+Enter');
  await click('#queue');
  await typed.waitFor();
  const saved = queue();
  assert.equal(saved.length, 1);
  const [note] = saved;
  assert.equal(note.id, submission);
  assert.equal(note.context.lit, 'true');
  assert.equal(note.context.viewport, '390×844');
  assert.deepEqual(note.shots, [note.id + '.jpg']);
  const [download] = await Promise.all([page.waitForEvent('download'), typed.locator('a').click()]);
  const jpeg = fs.readFileSync(await download.path());
  assert.deepEqual([...jpeg.subarray(0, 3)], [255, 216, 255]);
  assert.deepEqual([...jpeg.subarray(-2)], [255, 217]);
  console.log('Retried with the same ID and downloaded the saved JPEG.');

  await click('#hide');
  await lamp.click();
  assert.equal(await flameIsLit(), false);
  // A clipped adapter label must still allow saving an editable transcript.
  await page.evaluate(() => {
    const adapter = window.geniePreview;
    const context = adapter.context.bind(adapter);
    adapter.context = () => ({ ...context(), label: 'x'.repeat(319) + '💡tail', level: 0 });
  });
  await click('#launch');
  await click('#voice');
  assert.equal(await input.inputValue(), 'Add a dimmer');
  assert.ok(await find('#save').isDisabled());
  await click('#voice');
  await input.fill('Add a dimmer switch.');
  await click('#save');
  await click('#queue');
  await cards.nth(1).getByTitle('Move up').click();
  await cards.first().filter({ hasText: 'Add a dimmer switch.' }).waitFor();
  const [spoken, second] = queue();
  assert.equal(spoken.priority, 1);
  assert.equal(spoken.text, 'Add a dimmer switch.');
  assert.equal(spoken.context.lit, 'false');
  assert.equal(spoken.dictated, true);
  assert.equal(spoken.context.label, 'x'.repeat(319) + '💡');
  assert.equal(spoken.context.level, '0');
  assert.equal(second.id, note.id);
  assert.equal(second.priority, 2);
  console.log('Edited a simulated transcript and verified priority through the CLI.');

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 1280, height: 800 });
  for (const [state, message] of [
    ['working', 'Checking refresh.'],
    ['required', 'Remember the light across tabs?'],
    ['done', 'Verified in this tab.'],
  ]) {
    genie('status', note.id, state, message);
    await find('article[data-state=' + state + ']').filter({ hasText: message }).waitFor();
    if (state === 'required') await find('#queue.alert').waitFor();
    console.log('Observed the CLI status in the browser:', state);
  }
  assert.deepEqual(queue().map((row) => row.id), [spoken.id]);
  await typed.getByRole('button', { name: 'Archive', exact: true }).click();
  await typed.waitFor({ state: 'hidden' });
  await filter.selectOption('archived');
  await typed.getByRole('button', { name: 'Restore to Done' }).click();
  await typed.waitFor({ state: 'hidden' });
  console.log('Archived the completed note and restored it to Done.');
  await filter.selectOption('done');
  await typed.getByRole('button', { name: 'Reopen' }).click();
  const followup = 'Also remember the dimmer position.';
  await input.fill(followup);
  await click('#save');
  await click('#queue');
  await filter.selectOption('open');
  await typed.filter({ hasText: followup }).waitFor();
  const reopened = queue().find((row) => row.id === note.id);
  assert.equal(reopened.status, 'queued');
  assert.ok(reopened.text.includes(original) && reopened.text.includes(followup));
  assert.equal(reopened.context.lit, 'false');
  assert.deepEqual(reopened.shots, note.shots);
  console.log('Reopened the original note with its attachment and new context.');

  assert.deepEqual(fs.readFileSync(index), html);
  const version = await page.locator('script[data-version]').getAttribute('data-version');
  try {
    fs.appendFileSync(index, '\n<!-- browser acceptance revision -->\n');
    await find('#revision[data-reload]').click();
    await page.locator('script[data-version]:not([data-version="' + version + '"])')
      .waitFor({ state: 'attached' });
    assert.equal(await mark.getAttribute('src'), 'genie.svg');
    await lamp.click();
    assert.equal(await mark.getAttribute('src'), 'genie.svg#steady');
    assert.equal(await flameIsLit(), true);
    await click('#queue');
    assert.equal(await filter.inputValue(), 'open');
    await typed.filter({ hasText: followup }).waitFor();
    console.log('Reloaded the changed build and retained the queue filter and history.');
  } finally {
    fs.writeFileSync(index, html);
  }
}

async function run() {
  // Hosted runners can spend most of a short launch budget starting system Chrome.
  const shell = process.env.GENIE_BROWSER === 'shell';
  console.log('Launching', shell ? 'Playwright headless shell' : 'system Chrome');
  const browser = await chromium.launch({
    channel: shell ? undefined : 'chrome',
    timeout: 12000,
    // Prevent the macOS updater from keeping Chrome's output pipes open.
    args: ['--genie-worker', '--disable-background-networking',
      ...(process.platform === 'darwin' ? ['--disable-updater-scheduler'] : [])],
  });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    if (process.argv.includes('--launch-only')) {
      console.log('Opened a fresh page with browser version', browser.version());
      return;
    }
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    console.log('Opened a browser for the disposable lamp preview.');
    // Keep the public files, queue and browser profile disposable.
    const build = path.join(root, 'public');
    const example = path.join(__dirname, '../examples');
    fs.cpSync(path.join(example, 'lamp'), build, { recursive: true });
    fs.copyFileSync(path.join(example, 'lamp.adapter.js'), path.join(root, 'adapter.js'));
    const server = await preview({
      root, project: 'lamp', build: 'public', adapter: 'adapter.js', port: 0,
    });
    try {
      await exercise(page, 'http://' + server.authority + '/lamp/');
    } finally {
      await new Promise(resolve => {
        server.close(resolve);
        server.closeAllConnections();
      });
    }
    assert.deepEqual(fs.readFileSync(path.join(build, 'index.html')),
      fs.readFileSync(path.join(example, 'lamp/index.html')));
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
}

run().finally(() => fs.rmSync(root, { recursive: true, force: true })).catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
