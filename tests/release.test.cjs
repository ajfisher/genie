'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const pkg = require('../package.json');
const lock = require('../package-lock.json');
const config = require('../release-please-config.json');
const versions = require('../.release-please-manifest.json');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

test('public npm identity, licence and repository agree with the lockfile', () => {
  assert.equal(pkg.name, '@ajfisher/genie');
  assert.equal(pkg.private, undefined);
  assert.equal(pkg.publishConfig.access, 'public');
  assert.equal(pkg.repository.url, 'https://github.com/ajfisher/genie.git');
  assert.equal(pkg.license, 'MIT');
  assert.match(read('LICENSE'), /MIT License[\s\S]*Copyright .* ajfisher/);
  assert.ok(read('README.md').includes(pkg.name));
  assert.deepEqual(pkg.bin, { 'genie-agent': 'tools/npm-cli.cjs' });
  assert.equal(fs.statSync(path.join(__dirname, '..', pkg.bin['genie-agent'])).mode & 0o111, 0o111);
  for (const field of ['name', 'version']) assert.equal(lock[field], pkg[field]);
  for (const field of ['name', 'version', 'license', 'bin', 'engines', 'os']) {
    assert.deepEqual(lock.packages[''][field], pkg[field]);
  }
  for (const field of ['dependencies', 'optionalDependencies', 'peerDependencies']) {
    assert.deepEqual(pkg[field] ?? {}, {});
  }
});

test('Release Please tracks a single package and stable v-prefixed tags', () => {
  assert.equal(config['release-type'], 'node');
  assert.equal(config['include-component-in-tag'], false);
  assert.notEqual(config['include-v-in-tag'], false);
  assert.deepEqual(Object.keys(config.packages), ['.']);
  assert.equal(config.packages['.']['package-name'], pkg.name);
  assert.deepEqual(Object.keys(versions), ['.']);
  // The zero manifest marks the unpublished bootstrap. Release Please replaces it.
  if (versions['.'] === '0.0.0') {
    assert.equal(pkg.version, config['initial-version'] + '-rc.0');
  } else {
    assert.match(pkg.version, /^\d+\.\d+\.\d+$/);
    assert.equal(versions['.'], pkg.version);
  }
});
