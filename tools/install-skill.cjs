'use strict';

const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const manifest = require('../package.json');

function install() {
  const home = process.env.CODEX_HOME || '~/.codex';
  const prefix = 'skills/genie/';
  const source = path.resolve(__dirname, '..', prefix);
  const files = manifest.files.filter(name => name.startsWith(prefix))
    .map(name => name.slice(prefix.length));
  if (!files.includes('SKILL.md') || !files.includes('scripts/genie.cjs') ||
      files.some(name => {
        const file = path.resolve(source, name);
        return !file.startsWith(source + path.sep) || fs.realpathSync(file) !== file ||
               !fs.statSync(file).isFile();
      })) {
    throw new Error('Incomplete Genie skill. Check the package contents.');
  }

  const base = home === '~' || home.startsWith('~/') ? path.join(os.homedir(), home.slice(1)) : home;
  const parent = path.resolve(base, 'skills');
  const target = path.join(parent, 'genie');
  fs.mkdirSync(parent, { recursive: true });
  try {
    fs.mkdirSync(target);
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
    throw new Error(`Already exists at ${target}. Compare or back up that copy first.`);
  }
  for (const file of files) {
    const dest = path.join(target, file);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(path.join(source, file), dest, fs.constants.COPYFILE_EXCL);
  }
  console.log(`Installed ${target}. Open a new Codex session to try $genie.`);
}

module.exports = { install };
if (require.main === module) {
  try {
    install();
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
