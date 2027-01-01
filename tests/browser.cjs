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
    if (state === 'required') await find('#attention.alert').waitFor();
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

async function decisions(page, url) {
  const overlay = page.locator('aside:has(#launch)');
  const find = selector => overlay.locator(selector);
  const click = selector => find(selector).click();
  const action = name => overlay.getByRole('button', { name, exact: true }).click();
  const input = find('textarea');
  const items = find('#items');
  const cards = find('#items article');
  const [routine, note] = queue();
  const show = () => JSON.parse(genie('show', note.id));
  const ask = (...args) => genie('status', note.id, 'required', ...args);
  const done = () => genie('status', note.id, 'done', 'Verified the light.', '--try', 'Try the glow.');
  const log = path.join(root, '.local/feedback/lamp.jsonl');
  const photos = path.join(root, '.local/feedback/lamp');
  const originalPhotos = fs.readdirSync(photos);
  genie('status', routine.id, 'done', 'Routine check.');
  ask('Reset on close?');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(url);
  await click('#attention');
  await action('Reply');
  assert.ok(await find('#snapshot').isHidden());
  await input.fill('Please remember it');
  await input.press('Escape');
  ask('Reset after closing?', '--choice', 'Reset', '--choice', 'Remember',
    '--recommend', 'Reset for a fresh start.');
  await click('#launch');
  assert.equal(await input.inputValue(), 'Please remember it');
  await click('#save');
  await find('#status[data-error]').filter({ hasText: 'changed' }).waitFor();
  assert.equal(await input.inputValue(), 'Please remember it');
  assert.equal(show().status, 'required');
  await input.fill('');
  await input.press('Escape');
  console.log('Preserved a mobile draft when its question changed.');

  await click('#attention');
  await items.filter({ hasText: 'Reset after closing?' }).waitFor();
  assert.equal(await cards.count(), 1);
  assert.ok(await find('.report p').isHidden());
  await click('.report summary');
  assert.ok(await find('.report p').isVisible());
  await action('Reply');
  assert.match(await find('#question').innerText(), /fresh start/);
  await action('Remember');
  assert.equal(await input.inputValue(), 'Remember');
  await input.fill('Remember for one day.');
  assert.ok(await find('#question button').first().isDisabled());
  // The server gets the answer but the first response never reaches the browser.
  await page.route('**/_feedback/replies', async route => {
    const response = await route.fetch();
    assert.equal(response.status(), 204);
    await route.abort();
  }, { times: 1 });
  await click('#save');
  await find('#status[data-error]').waitFor();
  assert.equal(show().status, 'queued');
  await input.press('Control+Enter');
  await items.filter({ hasText: 'All caught up.' }).waitFor();
  assert.equal(show().latestDecision.answer, 'Remember for one day.');
  assert.equal(JSON.parse(genie('history', note.id, '--decisions')).length, 1);
  assert.deepEqual(show().context, note.context);
  assert.deepEqual(show().shots, note.shots);
  await click('#queue');
  assert.equal(await find('#filter').inputValue(), 'open');
  await find('summary').filter({ hasText: 'Past decisions' }).click();
  await items.filter({ hasText: 'Reply · Remember for one day.' }).waitFor();
  console.log('Recovered a lost answer response and read one decision in the original filter.');

  done();
  await click('#attention');
  await items.filter({ hasText: 'Try the glow.' }).waitFor();
  assert.equal(await cards.count(), 1);
  const unchanged = fs.readFileSync(log);
  await action('Compare');
  const image = find('#evidence img');
  await image.waitFor();
  await image.evaluate(img => img.decode());
  const saved = await image.getAttribute('src');
  await click('#now');
  await find('#now[aria-pressed=true]').waitFor();
  await image.evaluate(img => img.decode());
  assert.match(await image.getAttribute('src'), /^data:image[/]jpeg/);
  await click('#before');
  assert.equal(await image.getAttribute('src'), saved);
  await click('#viewApp');
  assert.ok(await image.isHidden());
  await page.locator('main button').click();
  await click('#viewApp');
  await click('#retake');
  await find('#now[aria-pressed=true]').waitFor();
  await click('#back');
  assert.equal(await image.getAttribute('src'), null);
  assert.deepEqual(fs.readFileSync(log), unchanged);
  assert.deepEqual(fs.readdirSync(photos), originalPhotos);
  console.log('Compared saved and temporary scenes without a queue write.');

  await action('Looks good');
  await items.filter({ hasText: 'All caught up.' }).waitFor();
  assert.equal(show().status, 'archived');
  await find('#filter').selectOption('archived');
  await cards.filter({ hasText: 'Verified the light.' }).waitFor();
  await action('Restore to Done');
  await find('#attention').waitFor();
  await page.route('**/_feedback/adapter.js', route => route.fulfill({
    contentType: 'text/javascript', body: 'window.geniePreview = {version:1};',
  }), { times: 1 });
  await page.reload();
  await click('#attention');
  await action('Compare');
  await image.waitFor();
  assert.ok(await find('#now').isHidden());
  await click('#viewApp');
  await click('#back');
  await action('Needs work…');
  await input.fill('Reduce the glow.');
  assert.ok(await find('#snapshot').isHidden());
  await click('#save');
  await find('form').waitFor({ state: 'hidden' });
  assert.equal(show().status, 'queued');
  assert.equal(show().try, undefined);
  assert.equal(show().latestDecision.answer, 'Remember for one day.');
  assert.match(show().text, /Reduce the glow/);
  console.log('Accepted, restored and reopened a reviewed change without a capture hook.');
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
      const url = 'http://' + server.authority + '/lamp/';
      await exercise(page, url);
      await decisions(page, url);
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
