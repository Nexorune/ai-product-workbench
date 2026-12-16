"""Stage submission tests. Human-review fixtures are isolated, never user projects."""
import copy
import importlib.util
import json
import sqlite3
import tempfile
import unittest
from pathlib import Path

SCRIPT = Path(__file__).resolve().parents[1] / 'WorkbenchCore/crates/workbench-app/assets/builtin-skills/product-lifecycle/scripts/project_state.py'
spec = importlib.util.spec_from_file_location('staged_project', SCRIPT)
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


class WorkflowTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name).resolve()
        self.run_command('init', title='Workflow fixture', idea='Test stage gates')
        for name in ('prd', 'prd_checklist', 'technical', 'acceptance', 'plan', 'backend_plan', 'interfaces', 'instructions'):
            (self.root / (name + '.md')).write_text(name + ' test fixture', encoding='utf-8')
        self.run_command('spec', **{key: key + '.md' for key in ('prd', 'technical', 'acceptance', 'plan')})
        self.run_command('workflow-enable')

    def tearDown(self):
        self.temp.cleanup()

    def run_command(self, command, **args):
        return module.execute(self.root, command, **args)

    def state(self):
        return self.run_command('status')

    def save_fixture(self, state):
        state.pop('spec_current', None)
        state.pop('workflow_current', None)
        state.pop('workflow_issues', None)
        with sqlite3.connect(self.root / '.product-manager/state.sqlite3') as db:
            db.execute('UPDATE state SET payload=? WHERE id=1', (json.dumps(state),))

    def submit(self, stage, **extra):
        self.run_command('workflow-start', stage=stage)
        docs = {key: './' + key + '.md' for key in module.workflow.DOCUMENTS[stage]}
        checklist = [{'id': key, 'result': 'yes'} for key in module.workflow.CHECKS]
        return self.run_command('workflow-submit', stage=stage, documents=docs, checklist=checklist, **extra)

    def human_fixture(self, stage):
        """Only fixture approval. Real authenticated API interop is tested separately."""
        state = self.submit(stage)
        entry = state['workflow']['stages'][stage]
        entry.update(status='approved', approved_by='test-human', approved_at=module.now())
        state['workflow']['current_stage'] = module.workflow.STAGES[module.workflow.STAGES.index(stage) + 1]
        if stage == 'technical':
            state['confirmed_version'] = state['version']
        self.save_fixture(state)

    def backend_fixture(self):
        self.human_fixture('requirements')
        self.human_fixture('technical')
        self.run_command('start', version=self.state()['version'])

    def test_no_legacy_or_cli_approval_and_no_skipping(self):
        before = self.state()
        for command, args in [('confirm', {'version': before['version'], 'evidence': 'yes'}),
                              ('workflow-approve', {'stage': 'requirements'}),
                              ('workflow-start', {'stage': 'backend'}),
                              ('start', {'version': before['version']})]:
            with self.assertRaises(module.ProjectError):
                self.run_command(command, **args)
            self.assertEqual(before, self.state())

    def test_canonical_paths_and_review_blocks_new_tasks(self):
        self.human_fixture('requirements')
        state = self.submit('technical')
        self.assertEqual(state['workflow']['stages']['technical']['documents'], state['spec'])
        self.assertTrue(self.state()['workflow_current'])
        with self.assertRaisesRegex(module.ProjectError, 'awaiting'):
            self.run_command('workflow-check', stage='technical')

    def test_submit_failure_is_atomic_and_snapshot_escape_is_rejected(self):
        self.run_command('workflow-start', stage='requirements')
        before = self.state()
        for checklist in ([], [{'id': key, 'result': 'no'} for key in module.workflow.CHECKS]):
            with self.assertRaises(module.ProjectError):
                self.run_command('workflow-submit', stage='requirements', documents={'prd': 'prd.md', 'prd_checklist': 'prd_checklist.md'}, checklist=checklist)
            self.assertEqual(before, self.state())
        with tempfile.TemporaryDirectory() as outside:
            path = Path(outside) / 'private.md'
            path.write_text('external')
            (self.root / 'escape.md').symlink_to(path)
            with self.assertRaisesRegex(module.workflow.WorkflowError, 'inside'):
                module.workflow.document(self.root, 'escape.md')

    def test_changed_previous_document_blocks_dispatch_and_status_without_mutation(self):
        self.backend_fixture()
        before = self.state()
        (self.root / 'prd_checklist.md').write_text('changed')
        with self.assertRaisesRegex(module.ProjectError, 'changed'):
            self.run_command('check', version=before['version'])
        state = self.state()
        self.assertFalse(state['workflow_current'])
        self.assertEqual(state['workflow'], before['workflow'])

    def test_technical_change_preserves_requirements_but_scope_change_resets(self):
        self.backend_fixture()
        (self.root / 'technical.md').write_text('revised architecture')
        state = self.run_command('spec', **{key: key + '.md' for key in ('prd', 'technical', 'acceptance', 'plan')})
        self.assertEqual(state['workflow']['current_stage'], 'technical')
        self.assertEqual(state['workflow']['stages']['requirements']['status'], 'approved')
        self.assertIsNone(state['confirmed_version'])
        state = self.run_command('decision', key='audience', value='different', source='explicit request')
        self.assertEqual(state['workflow']['current_stage'], 'requirements')
        self.assertTrue(all(s['status'] == 'pending' for s in state['workflow']['stages'].values()))

    def test_current_attempt_requires_complete_real_evidence_and_bundle(self):
        self.backend_fixture()
        version = self.state()['version']
        for kind in ('test', 'preview', 'model'):
            self.run_command('record', version=version, kind=kind, status='passed', detail='Explicit test fixture only')
        state = self.state()
        entry = state['workflow']['stages']['backend']
        entry['documents'] = {key: module.workflow.document(self.root, key + '.md') for key in module.workflow.DOCUMENTS['backend']}
        (self.root / 'screen.png').write_bytes(b'\x89PNG\r\n\x1a\n' + b'\0\0\0\rIHDR' + b'\0' * 8)
        entry['bundle'] = {'checklist': [{'id': key, 'result': 'yes'} for key in module.workflow.CHECKS],
                           'instructions': module.workflow.document(self.root, 'instructions.md'),
                           'screenshot': {'path': 'screen.png', 'sha256': module.hashlib.sha256((self.root / 'screen.png').read_bytes()).hexdigest()}}
        module.workflow.stage_current(self.root, state, 'backend')
        for mutation in ('attempt', 'pending', 'detail', 'at', 'typed_attempt', 'typed_version', 'bad_evidence'):
            broken = copy.deepcopy(state)
            if mutation == 'attempt':
                broken['workflow']['stages']['backend']['attempt'] += 1
            elif mutation == 'typed_attempt':
                broken['evidence'][-1]['attempt'] = True
            elif mutation == 'typed_version':
                broken['evidence'][-1]['version'] = float(state['version'])
            elif mutation == 'bad_evidence':
                broken['evidence'] = [None]
            elif mutation == 'pending':
                broken['evidence'][-1]['status'] = 'pending'
            else:
                broken['evidence'][-1][mutation] = ''
            with self.assertRaisesRegex(module.workflow.WorkflowError, 'all pass'):
                module.workflow.stage_current(self.root, broken, 'backend')

    def test_malformed_types_are_never_approvals(self):
        self.backend_fixture()
        state = self.state()
        for target, key, value in [('workflow', 'schema', True), ('workflow', 'version', float(state['version'])),
                                   ('workflow', 'revision', True), ('state', 'version', 0),
                                   ('state', 'confirmed_version', float(state['version'])),
                                   ('requirements', 'approved_by', ' '), ('technical', 'approved_at', True),
                                   ('closeout', 'attempt', True)]:
            broken = copy.deepcopy(state)
            destination = broken if target == 'state' else broken['workflow'] if target == 'workflow' else broken['workflow']['stages'][target]
            destination[key] = value
            with self.assertRaises(module.workflow.WorkflowError):
                module.workflow.check(self.root, broken)


if __name__ == '__main__':
    unittest.main()
