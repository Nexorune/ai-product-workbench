/**
 * The hand-off exists to turn a free-form chat into a file a product role can
 * read. These tests pin the three things that make it trustworthy: it takes raw
 * material (not a summary), it writes the file before navigating, and it refuses
 * to navigate when the write fails.
 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import React from 'react';
import HandoffPanel, {
  collectHandoff,
  HandoffTrigger,
} from '@/renderer/pages/conversation/ProductFlow/HandoffBar';

const state = vi.hoisted(() => ({
  navigate: vi.fn(),
  status: vi.fn(),
  create: vi.fn(),
  write: vi.fn(),
}));

vi.mock('react-router-dom', () => ({
  useNavigate: () => state.navigate,
}));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string) => key,
  }),
}));

vi.mock('@/common', () => ({
  ipcBridge: {
    product: {
      status: { invoke: state.status },
      create: { invoke: state.create },
    },
    fs: { writeFile: { invoke: state.write } },
    dialog: { showOpen: { invoke: vi.fn() } },
  },
}));

vi.mock('@renderer/pages/conversation/Messages/hooks', () => ({
  useMessageList: () => [],
}));

vi.mock('@renderer/pages/conversation/utils/chatSurfaceWidth', () => ({
  getChatSurfaceWidthClass: () => '',
}));

vi.mock('@/renderer/components/workspace', () => ({
  addRecentWorkspace: vi.fn(),
  getRecentWorkspaces: () => [],
}));

// The failure path calls Message.error, whose toast needs a real portal host.
vi.mock('@arco-design/web-react', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>();
  return {
    ...actual,
    Message: { error: vi.fn(), warning: vi.fn(), success: vi.fn(), info: vi.fn() },
  };
});

const text = (id: string, position: 'left' | 'right', content: string) => ({
  id,
  type: 'text',
  position,
  content: { content },
});

const content = { request: '我想做记账', answer: '竞品分析结论' };

beforeEach(() => {
  state.navigate.mockClear();
  state.status.mockReset();
  state.create.mockReset();
  state.write.mockReset();
});

describe('collectHandoff', () => {
  it('takes the first request and the latest answer', () => {
    const handoff = collectHandoff([
      text('1', 'right', '我想做记账'),
      text('2', 'left', '第一版'),
      text('3', 'right', '再深一点'),
      text('4', 'left', '最后一版'),
    ] as never);

    expect(handoff.request).toBe('我想做记账');
    expect(handoff.answer).toBe('最后一版');
  });

  it('returns an empty answer before the assistant has replied', () => {
    expect(collectHandoff([text('1', 'right', '我想做记账')] as never).answer).toBe('');
  });

  it('clips a runaway answer instead of pasting the whole transcript', () => {
    const handoff = collectHandoff([text('1', 'left', 'x'.repeat(9000))] as never);
    expect(handoff.answer.length).toBeLessThan(4100);
    expect(handoff.answer.endsWith('…')).toBe(true);
  });
});

describe('HandoffTrigger', () => {
  it('renders the folded entry and reports its state', () => {
    render(<HandoffTrigger open={false} onToggle={vi.fn()} />);
    expect(screen.getByTestId('conversation-handoff-trigger')).toBeInTheDocument();
  });
});

describe('HandoffPanel', () => {
  it('renders nothing while collapsed', () => {
    const { container } = render(
      <HandoffPanel open={false} onClose={vi.fn()} workspace='/tmp/p' content={content} />
    );
    expect(container).toBeEmptyDOMElement();
  });

  it('shows the three stages once opened', () => {
    render(<HandoffPanel open onClose={vi.fn()} workspace='/tmp/p' content={content} />);
    expect(screen.getByTestId('conversation-handoff-bar')).toBeInTheDocument();
    expect(screen.getByTestId('handoff-research')).toBeInTheDocument();
    expect(screen.getByTestId('handoff-plan')).toBeInTheDocument();
    expect(screen.getByTestId('handoff-develop')).toBeDisabled();
  });

  it('writes chat-handoff.md into an existing project before navigating, without typing a prompt', async () => {
    state.status.mockResolvedValue({ version: 1 });
    state.write.mockResolvedValue(true);

    render(<HandoffPanel open onClose={vi.fn()} workspace='/tmp/p' content={content} />);
    fireEvent.click(screen.getByTestId('handoff-research'));

    await waitFor(() => expect(state.write).toHaveBeenCalled());
    const written = state.write.mock.calls[0][0];
    expect(written.path).toBe('/tmp/p/chat-handoff.md');
    expect(written.data).toContain('竞品分析结论');
    expect(written.data).toContain('我想做记账');

    await waitFor(() => expect(state.navigate).toHaveBeenCalled());
    const [route, options] = state.navigate.mock.calls[0];
    expect(route).toBe('/guid');
    expect(options.state.workspace).toBe('/tmp/p');
    expect(options.state.selectedAssistantId).toBe('product-analyst');
    // Nothing is typed on the user's behalf: the written file is the input,
    // and the role's own rules say to read it.
    expect(options.state.prefillPrompt).toBeUndefined();
    expect(options.state.focusPrefill).toBeUndefined();
  });

  it('stops instead of navigating when the file cannot be written', async () => {
    state.status.mockResolvedValue({ version: 1 });
    state.write.mockRejectedValue(new Error('read-only'));

    render(<HandoffPanel open onClose={vi.fn()} workspace='/tmp/p' content={content} />);
    fireEvent.click(screen.getByTestId('handoff-research'));

    await waitFor(() => expect(state.write).toHaveBeenCalled());
    expect(state.navigate).not.toHaveBeenCalled();
  });

  it('offers to create a project when the folder is not one yet', async () => {
    state.status.mockRejectedValue(new Error('not a project'));

    render(<HandoffPanel open onClose={vi.fn()} workspace='/tmp/p' content={content} />);
    fireEvent.click(screen.getByTestId('handoff-plan'));

    await waitFor(() => expect(screen.getByText('conversation.handoff.dialogTitle')).toBeInTheDocument());
    expect(state.navigate).not.toHaveBeenCalled();
  });
});
