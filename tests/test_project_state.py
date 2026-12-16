import importlib.util
import tempfile
import unittest
from pathlib import Path

SCRIPT = Path(__file__).resolve().parents[1] / 'WorkbenchCore/crates/workbench-app/assets/builtin-skills/product-lifecycle/scripts/project_state.py'
spec = importlib.util.spec_from_file_location('project_state', SCRIPT)
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


class ProjectStateTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name)
        self.run_command('init', title='客服工具', idea='为客服检索业务资料')
        (self.root / 'PRD.md').write_text('Confirmed product requirements')
        (self.root / 'acceptance.md').write_text('Observable acceptance criteria')

    def tearDown(self):
        self.temp.cleanup()

    def run_command(self, command, **args):
        return module.execute(self.root, command, **args)

    def register(self):
        return self.run_command('spec', prd='PRD.md', acceptance='acceptance.md')['version']

    def test_restart_preserves_decisions_and_init_does_not_replace_project(self):
        self.run_command('decision', key='用户', value='客服团队', source='用户明确回答')
        self.run_command('init', title='其他', idea='其他')
        state = self.run_command('status')
        self.assertEqual(state['title'], '客服工具')
        self.assertEqual(state['decisions']['用户']['value'], '客服团队')

    def test_confirm_requires_current_version_and_explicit_evidence(self):
        version = self.register()
        for v, evidence in [(version - 1, '可以'), (version, '')]:
            with self.assertRaises(module.ProjectError):
                self.run_command('confirm', version=v, evidence=evidence)
        self.assertIsNone(self.run_command('status')['confirmed_version'])

    def test_editing_document_blocks_old_confirmation(self):
        version = self.register()
        self.run_command('confirm', version=version, evidence='按这个范围开发')
        (self.root / 'PRD.md').write_text('Changed requirements')
        with self.assertRaisesRegex(module.ProjectError, 'Specification changed'):
            self.run_command('check', version=version)
        self.assertFalse(self.run_command('status')['spec_current'])

    def test_decision_change_invalidates_confirmation_and_keeps_history(self):
        version = self.register()
        self.run_command('confirm', version=version, evidence='可以')
        state = self.run_command('decision', key='用户', value='外部客户', source='用户改动')
        self.assertIsNone(state['confirmed_version'])
        with self.assertRaises(module.ProjectError):
            self.run_command('check', version=state['version'])
        self.assertTrue(any(h.get('confirmed_version') == version for h in state['history']))

    def test_evidence_is_versioned_and_pending_is_not_passed(self):
        version = self.register()
        self.run_command('confirm', version=version, evidence='可以')
        state = self.run_command('record', version=version, kind='model', status='pending', detail='未配置模型')
        self.assertEqual(state['evidence'][-1]['status'], 'pending')
        self.assertEqual(state['evidence'][-1]['version'], version)

    def test_new_spec_keeps_old_document_content(self):
        version = self.register()
        (self.root / 'PRD.md').write_text('New scope')
        self.register()
        previous = next(h for h in self.run_command('status')['history'] if h['version'] == version)
        self.assertEqual(previous['spec']['prd']['content'], 'Confirmed product requirements')

    def test_external_document_and_empty_document_are_rejected_without_change(self):
        before = self.run_command('status')
        (self.root / 'empty.md').touch()
        for prd in ['../outside.md', 'empty.md']:
            with self.assertRaises(module.ProjectError):
                self.run_command('spec', prd=prd, acceptance='acceptance.md')
        self.assertEqual(self.run_command('status'), before)

    def test_state_symlink_is_rejected(self):
        with tempfile.TemporaryDirectory() as outer:
            root = Path(outer)
            (root / '.product-manager').symlink_to(self.root / '.product-manager', target_is_directory=True)
            with self.assertRaises(module.ProjectError):
                module.execute(root, 'init', title='x', idea='y')


if __name__ == '__main__':
    unittest.main()
