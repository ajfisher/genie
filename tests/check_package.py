"""Pack and install locally with networking and lifecycle scripts disabled."""
import http.client
import json
from pathlib import Path
import selectors
import signal
import subprocess
import tempfile
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[1]
EXPECTED = {
    'package.json', 'README.md', 'bin/genie-agent.cjs',
    'examples/lamp/index.html', 'examples/lamp.adapter.js',
    'skills/genie/SKILL.md', 'skills/genie/agents/openai.yaml', 'skills/genie/scripts/genie.py',
    *('skills/genie/scripts/runtime/' + name for name in
      ['notes.py', 'server.py', 'live.py', 'overlay.js']),
}


def main():
    with tempfile.TemporaryDirectory() as tmp:
        app = Path(tmp) / 'consumer app'
        app.mkdir()
        (app / 'package.json').write_text('{"private":true}')
        packed, = json.loads(subprocess.check_output(
            ['npm', 'pack', '--json', '--ignore-scripts', '--offline', '--pack-destination', tmp],
            cwd=ROOT, timeout=10))
        files = {row['path'] for row in packed['files']}
        assert files == EXPECTED, files ^ EXPECTED
        subprocess.run(['npm', 'install', '--offline', '--no-audit', '--no-fund', '--ignore-scripts',
                        '--no-save', Path(tmp) / packed['filename']], cwd=app, check=True, timeout=10)
        command = [app / 'node_modules/.bin/genie-agent', '--project', 'lamp']
        assert json.loads(subprocess.check_output([*command, 'queue'], cwd=app, timeout=4)) == []
        assert not (app / '.local').exists()
        installed = app / 'node_modules' / packed['name']
        public = app / 'public'
        public.mkdir()
        html = (installed / 'examples/lamp/index.html').read_bytes()
        (public / 'index.html').write_bytes(html)
        args = [*command, 'preview', '--build', 'public', '--port', '0']
        with subprocess.Popen(args, cwd=app, stdout=subprocess.PIPE, text=True) as proc:
            try:
                with selectors.DefaultSelector() as poll:
                    poll.register(proc.stdout, selectors.EVENT_READ)
                    assert poll.select(4), 'Preview did not start'
                url = urlsplit(proc.stdout.readline().strip())
                assert url.hostname == '127.0.0.1' and url.path == '/lamp/'
                client = http.client.HTTPConnection(url.netloc, timeout=3)
                try:
                    client.request('GET', '/lamp?mode=test')
                    redirect = client.getresponse()
                    assert redirect.getheader('Location') == '/lamp/?mode=test'
                    redirect.read()
                    client.request('GET', url.path)
                    assert b'/_feedback/overlay.js' in client.getresponse().read()
                    client.request('POST', '/_feedback/notes', json.dumps({
                        'text': 'Keep the lamp lit', 'context': {}, 'id': '0123456789ab'}),
                        {'Content-Type': 'application/json', 'Origin': 'http://' + url.netloc})
                    assert client.getresponse().status == 204
                finally:
                    client.close()
                note, = json.loads(subprocess.check_output([*command, 'queue'], cwd=app, timeout=4))
                assert note['id'] == '0123456789ab'
                assert (app / '.local/feedback/lamp.jsonl').is_file()
                assert not (installed / '.local').exists()
                assert (public / 'index.html').read_bytes() == html
            finally:
                if proc.poll() is None:
                    proc.send_signal(signal.SIGINT)
                    try:
                        proc.wait(timeout=3)
                    except subprocess.TimeoutExpired:
                        proc.kill()
                        proc.wait()
            assert proc.returncode == 0, proc.returncode
        print(f'Checked {len(files)} packaged files, offline install, preview, capture, queue and shutdown.')


if __name__ == '__main__':
    main()
