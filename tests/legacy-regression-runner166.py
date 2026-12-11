"""The CI wrapper must fail even when a historical script merely prints failure."""
import importlib.util, json, subprocess, sys, tempfile, unittest
from pathlib import Path
from unittest.mock import patch
root = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('legacy_runner', root/'tools/run-legacy-regressions.py')
runner = importlib.util.module_from_spec(spec); spec.loader.exec_module(runner)

class LegacyRunnerSafety(unittest.TestCase):
    def run_suite(self, fake):
        with tempfile.TemporaryDirectory() as tmp:
            report=Path(tmp)/'results.json'
            with patch.object(sys,'argv',['runner','--report',str(report)]), patch.object(runner.subprocess,'run',fake):
                code=runner.main()
            return code,json.loads(report.read_text())

    def test_full_inventory_and_seed(self):
        commands=[]
        def fake(cmd, **kwargs):
            commands.append(cmd);kwargs['stdout'].write('PASS TEST case\n')
            return subprocess.CompletedProcess(cmd,0)
        code,rows=self.run_suite(fake)
        self.assertEqual(code,0);self.assertEqual(len(rows),16)
        self.assertEqual(len({r['file'] for r in rows}),16)
        self.assertTrue(all(r['pass'] for r in rows))
        self.assertEqual(next(c for c in commands if c[2].endswith('/sim.py'))[-1],'7')

    def test_printed_failure_cannot_be_green(self):
        def fake(cmd, **kwargs):
            kwargs['stdout'].write('  ✗ TEST failed check\nSONUÇ: 1 SORUN\n')
            return subprocess.CompletedProcess(cmd,0)
        code,rows=self.run_suite(fake)
        self.assertEqual(code,1)
        self.assertTrue(all(r['exit']==0 and r['failedChecks'] and not r['pass'] for r in rows))

    def test_nonzero_exit_cannot_be_green(self):
        def fake(cmd, **kwargs):
            kwargs['stdout'].write('TEST exception\n');return subprocess.CompletedProcess(cmd,1)
        code,rows=self.run_suite(fake)
        self.assertEqual(code,1);self.assertTrue(all(not r['pass'] for r in rows))

    def test_timeout_cannot_be_green(self):
        def fake(cmd, **kwargs):raise subprocess.TimeoutExpired(cmd,kwargs['timeout'])
        code,rows=self.run_suite(fake)
        self.assertEqual(code,1);self.assertTrue(all(r['exit']==124 and not r['pass'] for r in rows))

if __name__=='__main__':unittest.main()
