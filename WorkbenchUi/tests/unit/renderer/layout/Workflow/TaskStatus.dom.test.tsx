import React from 'react';
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { TConversationRuntimeSummary } from '@/common/config/storage';
import {
  hydrateSucceeded,
  localStopRequested,
  resetConversationRuntimeViewStoreForTest,
} from '@/renderer/pages/conversation/runtime/conversationRuntimeViewStore';
import TaskStatus from '@/renderer/pages/conversation/components/ChatLayout/TaskStatus';
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
const runtime = (overrides: Partial<TConversationRuntimeSummary> = {}): TConversationRuntimeSummary => ({
  state: 'running',
  can_send_message: false,
  has_task: true,
  task_status: 'running',
  is_processing: true,
  pending_confirmations: 0,
  turn_id: 'turn-1',
  ...overrides,
});
beforeEach(() => resetConversationRuntimeViewStoreForTest());
afterEach(cleanup);
describe('task status from live runtime', () => {
  it('shows an unsynced state before data arrives instead of claiming success', () => {
    render(<TaskStatus conversationId='conv-1' />);
    expect(screen.getByRole('status').textContent).toBe('conversation.taskStatus.syncing');
  });
  it('updates after approval is requested even if the runtime remains processing', () => {
    hydrateSucceeded('conv-1', runtime());
    render(<TaskStatus conversationId='conv-1' />);
    act(() => {
      hydrateSucceeded('conv-1', runtime({ pending_confirmations: 1 }));
    });
    expect(screen.getByRole('status').getAttribute('data-state')).toBe('waiting');
  });
  it('shows stopping rather than prompting for approval after cancellation', () => {
    hydrateSucceeded('conv-1', runtime({ pending_confirmations: 1 }));
    render(<TaskStatus conversationId='conv-1' />);
    act(() => {
      localStopRequested('conv-1', 'turn-1');
    });
    expect(screen.getByRole('status').getAttribute('data-state')).toBe('cancelling');
  });
  it('treats idle as waiting for instructions without claiming completion', () => {
    hydrateSucceeded(
      'conv-1',
      runtime({ state: 'idle', is_processing: false, can_send_message: true, turn_id: null, task_status: 'finished' })
    );
    render(<TaskStatus conversationId='conv-1' />);
    expect(screen.getByRole('status').textContent).toBe('conversation.taskStatus.idle');
  });
});
