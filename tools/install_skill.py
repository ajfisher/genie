"""Copy only the packaged skill files to a new Codex skill directory."""
import json
import os
from pathlib import Path
import shutil

ROOT = Path(__file__).resolve().parents[1]


def install(home):
    source = ROOT / 'skills/genie'
    target = home / 'skills/genie'
    entries = json.loads((ROOT / 'package.json').read_text())['files']
    files = [ROOT / path for path in entries if path.startswith('skills/genie/')]
    if source / 'SKILL.md' not in files or any(
        not path.is_file() or not path.resolve().is_relative_to(source) for path in files
    ):
        raise ValueError('Incomplete Genie skill. Check the package contents.')
    try:
        target.mkdir(parents=True, exist_ok=False)
    except FileExistsError:
        raise SystemExit(f'Already exists at {target}. Compare or back up that copy first.')
    for path in files:
        dest = target / path.relative_to(source)
        dest.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(path, dest)
    print(f'Installed {target}. Open a new Codex session to try $genie.')


if __name__ == '__main__':
    install(Path(os.environ.get('CODEX_HOME') or Path.home() / '.codex').expanduser())
