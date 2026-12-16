/**
 * The research panel used to start from a blank brief no matter what the user
 * had already typed on the home page, and it could not be closed: the auto-open
 * effect listed an inline callback in its dependencies, so every parent render
 * reopened the panel the user had just dismissed.
 */
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import React from 'react';
import ProductEntry from '@/renderer/pages/guid/ProductWorkbench/ProductEntry';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock('react-router-dom', () => ({
  useNavigate: () => vi.fn(),
}));

vi.mock('@/common', () => ({
  ipcBridge: {
    product: {
      create: { invoke: vi.fn() },
      researchStatus: { invoke: vi.fn().mockResolvedValue({ references: [] }) },
    },
    dialog: { showOpen: { invoke: vi.fn().mockResolvedValue([]) } },
  },
}));

// ProductEntry reads the sidebar's grouped history to build "continue project";
// the dropdown is not under test here, so an empty history is enough.
vi.mock('@/renderer/hooks/context/ConversationHistoryContext', () => ({
  useConversationHistoryContext: () => ({
    groupedHistory: { pinnedConversations: [], timelineSections: [] },
  }),
}));

// The panel itself is covered by its own concerns; here we only care which brief
// it is handed on open, and whether dismissing it sticks.
vi.mock('@/renderer/pages/guid/ProductWorkbench/ProductResearch', () => ({
  default: ({ initialQuestion, onClose }: { initialQuestion?: string; onClose: () => void }) => (
    <div data-testid='research-panel'>
      <span data-testid='research-brief'>{initialQuestion?.trim() || 'EMPTY'}</span>
      <button data-testid='research-close' onClick={onClose}>
        close
      </button>
    </div>
  ),
}));

vi.mock('@/renderer/pages/guid/ProductWorkbench/ProductProgress', () => ({
  default: () => <div data-testid='progress-panel' />,
}));

const entry = (intent?: string, onResearchDraft: () => void = vi.fn()) => (
  <ProductEntry
    workspace='/tmp/project'
    onSelect={vi.fn()}
    onIdea={vi.fn()}
    onPlan={vi.fn()}
    selectedRole='product-manager'
    onResearchDraft={onResearchDraft}
    autoOpenResearch
    intent={intent}
  />
);

describe('ProductEntry research handoff', () => {
  it('hands the home-page input to the research panel as its default brief', async () => {
    render(entry('帮我拆解一下 ChatGPT 的记忆机制'));
    expect((await screen.findByTestId('research-brief')).textContent).toBe('帮我拆解一下 ChatGPT 的记忆机制');
  });

  it('leaves the brief empty when the home page is empty', async () => {
    render(entry(''));
    expect((await screen.findByTestId('research-brief')).textContent).toBe('EMPTY');
  });

  it('omits the brief entirely when no intent is passed at all', async () => {
    render(entry(undefined));
    expect((await screen.findByTestId('research-brief')).textContent).toBe('EMPTY');
  });

  it('stays closed after × even when the parent re-renders with a new callback', async () => {
    const { rerender } = render(entry('拆解 ChatGPT'));
    await screen.findByTestId('research-panel');

    fireEvent.click(screen.getByTestId('research-close'));
    expect(screen.queryByTestId('research-panel')).toBeNull();

    // GuidPage re-renders constantly and passes a fresh arrow every time; that
    // used to satisfy the effect's dependency list and reopen the panel.
    rerender(entry('拆解 ChatGPT', vi.fn()));
    expect(screen.queryByTestId('research-panel')).toBeNull();
  });

  it('reopens on arrival when the workspace changes', async () => {
    const { rerender } = render(entry('拆解 ChatGPT'));
    await screen.findByTestId('research-panel');
    fireEvent.click(screen.getByTestId('research-close'));
    expect(screen.queryByTestId('research-panel')).toBeNull();

    rerender(
      <ProductEntry
        workspace='/tmp/another-project'
        onSelect={vi.fn()}
        onIdea={vi.fn()}
        onPlan={vi.fn()}
        selectedRole='product-manager'
        onResearchDraft={vi.fn()}
        autoOpenResearch
        intent='另一个项目的拆解目标'
      />
    );
    expect(await screen.findByTestId('research-panel')).toBeTruthy();
  });
});
