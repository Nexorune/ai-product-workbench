import { fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import useSWR from 'swr';
import StageGateBar from '@/renderer/pages/conversation/ProductFlow/StageGateBar';

const { workflowInvoke } = vi.hoisted(() => ({ workflowInvoke: vi.fn() }));

vi.mock('swr', () => ({ default: vi.fn() }));
vi.mock('@/common', () => ({
  ipcBridge: {
    product: {
      workflow: { invoke: workflowInvoke },
    },
  },
}));
vi.mock('@renderer/pages/conversation/Preview', () => ({
  PreviewProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
vi.mock('@renderer/pages/guid/ProductWorkbench/ProductWorkflow', () => ({ default: () => null }));

const record = (stage: string, status: string) => ({
  version: 3,
  workflow: {
    current_stage: stage,
    revision: 2,
    stages: { [stage]: { status, documents: {}, bundle: undefined } },
  },
});

const mockSWR = (data: unknown) => {
  vi.mocked(useSWR).mockReturnValue({ data, mutate: vi.fn() } as never);
};

describe('StageGateBar', () => {
  beforeEach(() => {
    workflowInvoke.mockReset();
  });

  it('shows the decision next to the work when this role owns the waiting stage', () => {
    mockSWR(record('backend', 'review'));
    render(<StageGateBar workspace='/p' assistantId='product-developer' />);
    expect(screen.getByTestId('stage-gate-bar')).toBeInTheDocument();
  });

  it('stays out of the way once the stage is approved', () => {
    mockSWR(record('backend', 'approved'));
    render(<StageGateBar workspace='/p' assistantId='product-developer' />);
    expect(screen.queryByTestId('stage-gate-bar')).toBeNull();
  });

  it("does not offer another role's stage", () => {
    mockSWR(record('backend', 'review'));
    render(<StageGateBar workspace='/p' assistantId='product-manager' />);
    expect(screen.queryByTestId('stage-gate-bar')).toBeNull();
  });

  it('stays out of ordinary chats', () => {
    mockSWR(record('backend', 'review'));
    render(<StageGateBar workspace='/p' assistantId='aionui-assistant' />);
    expect(screen.queryByTestId('stage-gate-bar')).toBeNull();
  });

  it('stays out of projects without a workflow', () => {
    mockSWR({ version: 1 });
    render(<StageGateBar workspace='/p' assistantId='product-developer' />);
    expect(screen.queryByTestId('stage-gate-bar')).toBeNull();
  });

  it('lines up with the composer instead of spanning the whole chat column', () => {
    mockSWR(record('backend', 'review'));
    render(<StageGateBar workspace='/p' assistantId='product-developer' />);
    // The composer uses this class for its width and side gutters; sharing it
    // is what makes the two edges match.
    expect(screen.getByTestId('stage-gate-bar').parentElement).toHaveClass('chat-surface-fluid');
  });

  it('opens the materials below the titlebar, with only the documents scrolling', () => {
    mockSWR(record('backend', 'review'));
    render(<StageGateBar workspace='/p' assistantId='product-developer' />);
    fireEvent.click(screen.getByText('conversation.stageGate.view'));

    const modal = document.querySelector('.arco-modal') as HTMLElement | null;
    expect(modal).not.toBeNull();
    // A vertically centred tall modal pushes its header into the titlebar's
    // drag strip, where the close icon cannot receive clicks.
    expect(modal!.style.top).toBe('64px');
    expect(modal!.closest('.arco-modal-wrapper')).not.toHaveClass('arco-modal-wrapper-align-center');
    expect(modal!.querySelector('[data-testid="stage-gate-materials"]')).not.toBeNull();
  });
});
