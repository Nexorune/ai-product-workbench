import React from 'react';
import { Message } from '@arco-design/web-react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SWRConfig } from 'swr';
import {
  PRODUCT_WORKFLOW_CHECKS,
  PRODUCT_WORKFLOW_STAGES,
  type ProductDocument,
  type ProductRecord,
  type ProductWorkflowStage,
  type ProductWorkflowStageRecord,
} from '@/common/types/project';
import ProductWorkflow, { workflowCanApprove } from '@/renderer/pages/guid/ProductWorkbench/ProductWorkflow';
import ProductProgress from '@/renderer/pages/guid/ProductWorkbench/ProductProgress';

const mocks = vi.hoisted(() => ({ workflow: vi.fn(), status: vi.fn(), confirm: vi.fn(), preview: vi.fn() }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock('@/common', () => ({
  ipcBridge: {
    product: {
      workflow: { invoke: mocks.workflow },
      status: { invoke: mocks.status },
      confirm: { invoke: mocks.confirm },
    },
    fs: { getFilesByDir: { invoke: vi.fn(async () => []) } },
  },
}));
vi.mock('@/renderer/components/Markdown', () => ({
  // Workflow tests decide on acceptance, not on how a document is typeset.
  default: ({ children }: { children: string }) => <div data-testid='markdown-view'>{children}</div>,
}));
vi.mock('@/renderer/utils/file/previewPayload', () => ({ resolvePreviewPayload: mocks.preview }));
vi.mock('@/renderer/pages/conversation/Preview', () => ({
  PreviewProvider: ({ children }: { children: React.ReactNode }) => children,
  PreviewPanel: () => null,
  usePreviewContext: () => ({ openPreview: vi.fn(), closePreview: vi.fn(), isOpen: false }),
}));
const doc = (name: string): ProductDocument => ({
  path: `${name}.md`,
  content: `Verified ${name}`,
  sha256: 'a'.repeat(64),
});
const needed: Record<ProductWorkflowStage, string[]> = {
  requirements: ['prd', 'prd_checklist'],
  technical: ['prd', 'technical', 'acceptance', 'plan'],
  backend: ['backend_plan', 'interfaces'],
  frontend: ['frontend_adaptation', 'frontend_plan'],
  deployment: ['deployment_plan'],
  closeout: ['readme', 'closeout'],
};
function fixture(
  active: ProductWorkflowStage = 'backend',
  status: ProductWorkflowStageRecord['status'] = 'review'
): ProductRecord {
  const index = PRODUCT_WORKFLOW_STAGES.indexOf(active);
  const stages = Object.fromEntries(
    PRODUCT_WORKFLOW_STAGES.map((id, i) => [
      id,
      {
        status: i < index ? 'approved' : i === index ? status : 'pending',
        attempt: 1,
        documents: Object.fromEntries(needed[id].map((key) => [key, doc(key)])),
        bundle: {
          screenshot: { path: 'evidence/screenshot.png', sha256: 'b'.repeat(64) },
          instructions: doc('instructions'),
          checklist: PRODUCT_WORKFLOW_CHECKS.map((checkId) => ({ id: checkId, result: 'yes' })),
        },
      },
    ])
  ) as Record<ProductWorkflowStage, ProductWorkflowStageRecord>;
  return {
    version: 3,
    confirmed_version: 3,
    spec_current: true,
    spec: { prd: doc('prd'), technical: doc('technical'), acceptance: doc('acceptance'), plan: doc('plan') },
    workflow: { schema: 1, version: 3, revision: 7, current_stage: active, stages },
    workflow_current: true,
    evidence: (['test', 'preview', 'model'] as const).map((kind) => ({
      version: 3,
      stage: active,
      attempt: 1,
      kind,
      status: 'passed',
      detail: 'Observed actual result',
      at: '2026-10-27T00:00:00Z',
    })),
  };
}
function setup(record = fixture(), workspace = '/project') {
  const onChange = vi.fn();
  const onRefresh = vi.fn(async () => undefined);
  const view = render(
    <ProductWorkflow workspace={workspace} record={record} onChange={onChange} onRefresh={onRefresh} />
  );
  return { ...view, onChange, onRefresh };
}
beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(Message, 'success').mockReturnValue({ close: vi.fn() });
  vi.spyOn(Message, 'error').mockReturnValue({ close: vi.fn() });
  mocks.workflow.mockResolvedValue(fixture('frontend', 'pending'));
});
afterEach(() => vi.restoreAllMocks());

describe('stage acceptance requirements', () => {
  it('shows invalid persisted state without crashing or offering approval', () => {
    const record = fixture();
    Reflect.deleteProperty(record.workflow!.stages, 'technical');
    record.workflow_current = false;
    setup(record);
    expect(screen.getByRole('alert')).toHaveTextContent('guid.product.workflow.changed');
    expect(screen.queryByRole('button', { name: 'guid.product.workflow.approve' })).not.toBeInTheDocument();
    expect(mocks.workflow).not.toHaveBeenCalled();
  });

  it('requires explicit review and sends the exact workspace, version, stage and revision', async () => {
    const { onChange } = setup();
    const approve = screen.getByRole('button', { name: 'guid.product.workflow.approve' });
    expect(approve).toBeDisabled();
    expect(mocks.workflow).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('checkbox', { name: 'guid.product.workflow.reviewed' }));
    fireEvent.click(approve);
    await waitFor(() => expect(onChange).toHaveBeenCalled());
    expect(mocks.workflow).toHaveBeenCalledWith({
      workspace: '/project',
      version: 3,
      revision: 7,
      stage: 'backend',
      action: 'approve',
    });
  });

  it.each([
    'changed',
    'failedChecklist',
    'missingDocument',
    'pendingModel',
    'wrongAttempt',
    'unapprovedPriorStage',
    'emptyEvidence',
    'emptyEvidenceTime',
    'missingScreenshotHash',
  ] as const)('does not permit acceptance for %s', (failure) => {
    const record = fixture();
    const stage = record.workflow!.stages.backend;
    if (failure === 'changed') record.workflow_current = false;
    if (failure === 'failedChecklist') stage.bundle!.checklist[0].result = 'no';
    if (failure === 'missingDocument') delete stage.documents.interfaces;
    if (failure === 'pendingModel') record.evidence![2].status = 'pending';
    if (failure === 'wrongAttempt') record.evidence![2].attempt = 0;
    if (failure === 'unapprovedPriorStage') record.workflow!.stages.technical.status = 'review';
    if (failure === 'emptyEvidence') record.evidence![2].detail = ' ';
    if (failure === 'emptyEvidenceTime') record.evidence![2].at = ' ';
    if (failure === 'missingScreenshotHash') stage.bundle!.screenshot!.sha256 = '';
    expect(workflowCanApprove(record, 'backend')).toBe(false);
    setup(record);
    expect(screen.getByRole('button', { name: 'guid.product.workflow.approve' })).toBeDisabled();
  });

  it('requires all four registered technical documents to match the reviewed version', () => {
    const record = fixture('technical');
    expect(workflowCanApprove(record, 'technical')).toBe(true);
    record.spec!.technical!.sha256 = 'changed';
    expect(workflowCanApprove(record, 'technical')).toBe(false);
  });

  it('does not reuse a checked review after the revision changes', () => {
    const record = fixture();
    const { rerender, onChange, onRefresh } = setup(record);
    fireEvent.click(screen.getByRole('checkbox', { name: 'guid.product.workflow.reviewed' }));
    const newer = structuredClone(record);
    newer.workflow!.revision++;
    rerender(<ProductWorkflow workspace='/project' record={newer} onChange={onChange} onRefresh={onRefresh} />);
    expect(screen.getByRole('checkbox', { name: 'guid.product.workflow.reviewed' })).not.toBeChecked();
    expect(screen.getByRole('button', { name: 'guid.product.workflow.approve' })).toBeDisabled();
  });

  it('refreshes conflicts without locally advancing or retaining the checked approval', async () => {
    mocks.workflow.mockRejectedValueOnce({ status: 409 });
    const { onChange, onRefresh } = setup();
    fireEvent.click(screen.getByRole('checkbox', { name: 'guid.product.workflow.reviewed' }));
    fireEvent.click(screen.getByRole('button', { name: 'guid.product.workflow.approve' }));
    await waitFor(() => expect(onRefresh).toHaveBeenCalled());
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByRole('checkbox', { name: 'guid.product.workflow.reviewed' })).not.toBeChecked();
    expect(Message.error).toHaveBeenCalledWith('guid.product.workflow.conflict');
  });

  it('does not apply a late response to another project', async () => {
    let resolve!: (value: ProductRecord) => void;
    mocks.workflow.mockReturnValueOnce(
      new Promise<ProductRecord>((r) => {
        resolve = r;
      })
    );
    const { rerender, onChange, onRefresh } = setup();
    fireEvent.click(screen.getByRole('checkbox', { name: 'guid.product.workflow.reviewed' }));
    fireEvent.click(screen.getByRole('button', { name: 'guid.product.workflow.approve' }));
    rerender(
      <ProductWorkflow workspace='/other-project' record={fixture()} onChange={onChange} onRefresh={onRefresh} />
    );
    await act(async () => resolve(fixture('frontend', 'pending')));
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe('explicit stage actions', () => {
  it('does not start backend work before the technical stage is accepted', () => {
    const record = fixture('backend', 'pending');
    record.workflow!.stages.technical.status = 'review';
    setup(record);
    const start = screen.getByRole('button', { name: 'guid.product.workflow.start' });
    expect(start).toBeDisabled();
    fireEvent.click(start);
    expect(mocks.workflow).not.toHaveBeenCalled();
  });

  it('starts the current accepted-scope stage only on an explicit click', async () => {
    setup(fixture('backend', 'pending'));
    expect(mocks.workflow).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'guid.product.workflow.start' }));
    await waitFor(() =>
      expect(mocks.workflow).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'start', stage: 'backend', revision: 7 })
      )
    );
  });

  it('requires a reason before returning a stage for changes', async () => {
    setup();
    const reject = screen.getByRole('button', { name: 'guid.product.workflow.reject' });
    expect(reject).toBeDisabled();
    fireEvent.change(screen.getByLabelText('guid.product.workflow.reason'), {
      target: { value: 'The interface result does not match the requirement' },
    });
    fireEvent.click(reject);
    await waitFor(() =>
      expect(mocks.workflow).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'reject',
          stage: 'backend',
          reason: 'The interface result does not match the requirement',
        })
      )
    );
  });

  it('keeps reopening available when the submitted files have changed', async () => {
    const record = fixture();
    record.workflow_current = false;
    setup(record);
    fireEvent.change(screen.getByLabelText('guid.product.workflow.reason'), {
      target: { value: 'The interface contract changed' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'guid.product.workflow.reopen' }));
    await waitFor(() =>
      expect(mocks.workflow).toHaveBeenCalledWith(expect.objectContaining({ action: 'reopen', stage: 'backend' }))
    );
  });

  it('requires a separate consent before starting deployment and never approves it automatically', async () => {
    setup(fixture('deployment', 'pending'));
    const start = screen.getByRole('button', { name: 'guid.product.workflow.startDeployment' });
    expect(start).toBeDisabled();
    fireEvent.click(screen.getByRole('checkbox', { name: 'guid.product.workflow.deploymentConsent' }));
    fireEvent.click(start);
    await waitFor(() =>
      expect(mocks.workflow).toHaveBeenCalledWith(expect.objectContaining({ stage: 'deployment', action: 'start' }))
    );
    expect(mocks.workflow).toHaveBeenCalledTimes(1);
  });

  it('does not infer phase acceptance from a legacy confirmed specification', async () => {
    const record = fixture();
    delete record.workflow;
    delete record.workflow_current;
    setup(record);
    expect(mocks.workflow).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'guid.product.workflow.enable' }));
    await waitFor(() =>
      expect(mocks.workflow).toHaveBeenCalledWith({ workspace: '/project', version: 3, action: 'enable' })
    );
  });

  it('does not read a screenshot outside the selected workspace', async () => {
    const record = fixture();
    record.workflow!.stages.backend.bundle!.screenshot!.path = '../outside.png';
    setup(record);
    fireEvent.click(screen.getByRole('button', { name: 'guid.product.workflow.screenshot' }));
    await act(async () => undefined);
    expect(mocks.preview).not.toHaveBeenCalled();
  });

  it('displays the workflow review instead of the legacy requirements confirmation', async () => {
    mocks.status.mockResolvedValue(fixture());
    render(
      <SWRConfig value={{ provider: () => new Map(), errorRetryCount: 0 }}>
        <ProductProgress workspace='/project' onClose={vi.fn()} onPlan={vi.fn()} />
      </SWRConfig>
    );
    await screen.findByRole('button', { name: 'guid.product.workflow.approve' });
    expect(screen.queryByRole('button', { name: 'guid.product.confirmVersion' })).not.toBeInTheDocument();
    expect(mocks.confirm).not.toHaveBeenCalled();
  });
});
