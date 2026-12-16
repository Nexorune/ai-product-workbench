"""Regression checks for the shipped Python research helper."""
import copy
import importlib.util
import json
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

sys.dont_write_bytecode = True
HELPER = Path(__file__).resolve().parents[2] / 'workbench-app/assets/builtin-skills/product-research/scripts/research_state.py'
spec = importlib.util.spec_from_file_location('research_state', HELPER)
research = importlib.util.module_from_spec(spec)
spec.loader.exec_module(research)


def reference():
    return dict(id='', kind='source', name='Fixture', target='/fixture/source', question='Trace save',
                status='partial', summary='Actual fixture analysis', findings=[dict(id='save', title='Save',
                detail='Fixture evidence', confidence='observed', evidence=['fixture.rs:1'], selection='adopted')])


class ResearchStateTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.saved = research.save(self.root, reference())['references'][0]

    def test_reanalysis_preserves_cleared_selection_and_retains_removed_selected_findings(self):
        analysis = copy.deepcopy(self.saved)
        current = research.read(self.root / 'research')
        current['references'][0]['findings'][0]['selection'] = 'none'
        retained = copy.deepcopy(self.saved['findings'][0])
        retained.update(id='retained', selection='candidate')
        current['references'][0]['findings'].append(retained)
        research.atomic_write(self.root / 'research/references.json', json.dumps(current).encode())
        analysis['summary'] = 'Updated analysis'
        saved = research.save(self.root, analysis)['references'][0]
        self.assertEqual(saved['findings'][0]['selection'], 'none')
        self.assertEqual(saved['findings'][1]['id'], 'retained')
        self.assertEqual(saved['findings'][1]['selection'], 'candidate')
        self.assertEqual(saved['summary'], 'Updated analysis')

    def test_agent_cannot_mark_research_completed(self):
        with self.assertRaisesRegex(ValueError, 'Only the user marks research completed'):
            research.save(self.root, dict(reference(), status='completed'))
        with self.assertRaisesRegex(ValueError, 'Only the user marks research completed'):
            research.save(self.root, dict(copy.deepcopy(self.saved), status='completed'))

    def test_reference_the_user_closed_out_can_be_saved_again(self):
        store = self.root / 'research/references.json'
        state = json.loads(store.read_text())
        state['references'][0]['status'] = 'completed'
        store.write_text(json.dumps(state))
        again = {key: self.saved[key] for key in reference()}
        again.update(id=self.saved['id'], status='completed')
        self.assertEqual(research.save(self.root, again)['references'][0]['status'], 'completed')

    def test_process_exit_releases_lock_without_deleting_lock_file(self):
        code = '''import importlib.util,sys
sys.dont_write_bytecode=True
from pathlib import Path
s=importlib.util.spec_from_file_location('r',sys.argv[1]);m=importlib.util.module_from_spec(s);s.loader.exec_module(m)
with m.lock(Path(sys.argv[2])/'research'):
 print('locked',flush=True)
 sys.stdin.read()
'''
        child = subprocess.Popen([sys.executable, '-B', '-c', code, str(HELPER), str(self.root)],
                                 stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
        try:
            self.assertEqual(child.stdout.readline().strip(), 'locked')
            with self.assertRaisesRegex(ValueError, 'Research is being updated; retry shortly'):
                research.save(self.root, copy.deepcopy(self.saved))
        finally:
            child.kill()
            child.communicate(timeout=5)
        research.save(self.root, copy.deepcopy(self.saved))
        research.save(self.root, copy.deepcopy(self.saved))
        self.assertTrue((self.root / 'research/.references-lock').is_file())

    def test_old_directory_lock_is_preserved_and_explained(self):
        path = self.root / 'research/.references-lock'
        path.unlink(missing_ok=True)
        path.mkdir()
        with self.assertRaisesRegex(ValueError, 'Legacy research lock directory exists'):
            research.save(self.root, copy.deepcopy(self.saved))
        self.assertTrue(path.is_dir())

    @unittest.skipUnless(sys.platform != 'win32', 'Unix symlink check')
    def test_lock_symlink_is_rejected_without_changing_target(self):
        path = self.root / 'research/.references-lock'
        path.unlink(missing_ok=True)
        outside = self.root / 'outside'
        outside.write_text('unchanged')
        path.symlink_to(outside)
        with self.assertRaisesRegex(ValueError, 'Research store must not be a symlink'):
            research.save(self.root, copy.deepcopy(self.saved))
        self.assertEqual(outside.read_text(), 'unchanged')

    @unittest.skipUnless(hasattr(os, 'mkfifo'), 'Unix FIFO check')
    def test_fifo_lock_is_rejected_without_blocking(self):
        path = self.root / 'research/.references-lock'
        path.unlink()
        os.mkfifo(path)
        input_path = self.root / 'input.json'
        input_path.write_text(json.dumps(self.saved))
        result = subprocess.run([sys.executable, '-B', str(HELPER), '--workspace', str(self.root),
                                 'save', '--input', str(input_path)], capture_output=True, text=True, timeout=5)
        self.assertEqual(result.returncode, 1)
        self.assertIn('Research lock must be a regular file', result.stderr)


if __name__ == '__main__':
    unittest.main()
