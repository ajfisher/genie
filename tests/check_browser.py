"""Exercise a copy of the lamp, with a temporary queue and a real loopback preview."""
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import threading

ROOT = Path(__file__).resolve().parents[1]
CLI = ROOT / 'skills/genie/scripts/genie.py'
sys.path.insert(0, str(CLI.parent / 'runtime'))
from server import preview


def main():
    with tempfile.TemporaryDirectory() as tmp:
        root = Path(tmp)
        shutil.copytree(ROOT / 'examples/lamp', root / 'public')
        shutil.copyfile(ROOT / 'examples/lamp.adapter.js', root / 'adapter.js')
        index = root / 'public/index.html'
        original = index.read_bytes()
        with preview('lamp', 0, root, build='public', adapter='adapter.js') as http:
            worker = threading.Thread(target=http.serve_forever, args=(0.05,))
            worker.start()
            try:
                subprocess.run(['node', ROOT / 'tests/browser.cjs',
                                f'http://{http.authority}/lamp/', root, CLI], check=True)
                assert index.read_bytes() == original
            finally:
                http.shutdown()
                worker.join()


if __name__ == '__main__':
    main()
