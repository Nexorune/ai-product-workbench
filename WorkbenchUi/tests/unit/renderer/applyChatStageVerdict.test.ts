import { beforeEach, describe, expect, it, vi } from 'vitest';
import { applyChatStageVerdict } from '@/renderer/pages/conversation/ProductFlow/chatStageVerdict';

const { statusInvoke, workflowInvoke } = vi.hoisted(() => ({
  statusInvoke: vi.fn(),
  workflowInvoke: vi.fn(),
}));

vi.mock('@/common', () => ({
  ipcBridge: {
    product: {
      status: { invoke: statusInvoke },
      workflow: { invoke: workflowInvoke },
    },
  },
}));

const record = (stage: string, status: string) => ({
  version: 4,
  workflow: {
    current_stage: stage,
    revision: 7,
    stages: { [stage]: { status } },
  },
});

describe('applyChatStageVerdict', () => {
  beforeEach(() => {
    statusInvoke.mockReset();
    workflowInvoke.mockReset();
  });

  it('approves the stage the role owns while it is in review', async () => {
    statusInvoke.mockResolvedValue(record('requirements', 'review'));
    const outcome = await applyChatStageVerdict('/p', 'product-manager', '通过');
    expect(workflowInvoke).toHaveBeenCalledWith({
      workspace: '/p',
      version: 4,
      revision: 7,
      stage: 'requirements',
      action: 'approve',
    });
    expect(outcome).toEqual({ status: 'applied', stage: 'requirements', action: 'approve' });
  });

  it('does not approve a stage the agent has not submitted', async () => {
    statusInvoke.mockResolvedValue(record('requirements', 'working'));
    const outcome = await applyChatStageVerdict('/p', 'product-manager', '通过');
    expect(workflowInvoke).not.toHaveBeenCalled();
    expect(outcome).toEqual({ status: 'not-review' });
  });

  it('refuses a stage that belongs to another role', async () => {
    statusInvoke.mockResolvedValue(record('requirements', 'review'));
    const outcome = await applyChatStageVerdict('/p', 'product-developer', '通过');
    expect(workflowInvoke).not.toHaveBeenCalled();
    expect(outcome).toEqual({ status: 'not-review' });
  });

  it('keeps research chat out of the approval path', async () => {
    const outcome = await applyChatStageVerdict('/p', 'product-analyst', '通过');
    expect(statusInvoke).not.toHaveBeenCalled();
    expect(outcome).toBeNull();
  });

  it('falls back to the stage owner when the conversation role is unknown', async () => {
    statusInvoke.mockResolvedValue(record('requirements', 'review'));
    const outcome = await applyChatStageVerdict('/p', undefined, '通过', {
      skills: ['product-lifecycle', 'product-research'],
    });
    expect(outcome).toEqual({ status: 'applied', stage: 'requirements', action: 'approve' });
  });

  it('ignores agreement in a project without a workflow', async () => {
    statusInvoke.mockResolvedValue({ version: 1 });
    const outcome = await applyChatStageVerdict('/p', 'product-manager', '通过');
    expect(workflowInvoke).not.toHaveBeenCalled();
    expect(outcome).toBeNull();
  });

  it('records a rejection with its reason', async () => {
    statusInvoke.mockResolvedValue(record('technical', 'review'));
    await applyChatStageVerdict('/p', 'product-manager', '退回：范围太大');
    expect(workflowInvoke).toHaveBeenCalledWith(
      expect.objectContaining({ stage: 'technical', action: 'reject', reason: '范围太大' })
    );
  });
});
