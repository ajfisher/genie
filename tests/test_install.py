import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]


class SkillInstallTests(unittest.TestCase):
    def test_fresh_install_and_refuse_overwrite(self):
        with tempfile.TemporaryDirectory() as tmp:
            home = Path(tmp) / 'host home'
            env = dict(os.environ, CODEX_HOME=str(home))
            cmd = [sys.executable, '-IB', ROOT / 'tools/install_skill.py']
            subprocess.run(cmd, env=env, capture_output=True, check=True, timeout=4)
            skill = home / 'skills/genie'
            self.assertTrue((skill / 'SKILL.md').is_file())
            self.assertTrue((skill / 'agents/openai.yaml').is_file())
            cli = skill / 'scripts/genie.py'
            output = subprocess.check_output(
                [sys.executable, '-IB', cli, '--project', 'sample', 'queue'], cwd=tmp, timeout=4)
            self.assertEqual(output.strip(), b'[]')
            (skill / 'SKILL.md').write_text('local edits')
            again = subprocess.run(cmd, env=env, capture_output=True, timeout=4)
            self.assertNotEqual(again.returncode, 0)
            self.assertEqual((skill / 'SKILL.md').read_text(), 'local edits')


if __name__ == '__main__':
    unittest.main()
