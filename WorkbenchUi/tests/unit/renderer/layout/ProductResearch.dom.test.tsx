import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import i18nConfig from '@/common/config/i18n-config.json';
import React from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { SWRConfig } from 'swr';
import { Message, Modal } from '@arco-design/web-react';
import ProductResearch from '@/renderer/pages/guid/ProductWorkbench/ProductResearch';
import { ProductRoles } from '@/renderer/pages/guid/ProductWorkbench/ProductEntry';
import type { ResearchReference } from '@/common/types/project';

const mocks = vi.hoisted(() => ({ status: vi.fn(), save: vi.fn(), choose: vi.fn(), write: vi.fn() }));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock('@/common', () => ({
  ipcBridge: {
    product: { researchStatus: { invoke: mocks.status }, researchSave: { invoke: mocks.save } },
    dialog: { showOpen: { invoke: mocks.choose } },
    fs: { writeFile: { invoke: mocks.write } },
  },
}));
vi.mock('@/renderer/components/workspace', () => ({ addRecentWorkspace: vi.fn(), getRecentWorkspaces: () => [] }));
vi.mock('@/renderer/pages/guid/ProductWorkbench/ProductProgress', () => ({ default: () => null }));

const reference: ResearchReference = {
  id: 'ref-1',
  name: 'Example site',
  kind: 'website',
  target: 'https://example.com',
  question: 'Onboarding',
  status: 'partial',
  summary: 'Observed sign-in; backend unknown',
  findings: [
    {
      id: 'f1',
      title: 'Email login',
      detail: 'Has email field',
      confidence: 'observed',
      evidence: ['screenshot:login'],
      selection: 'candidate',
    },
    {
      id: 'f2',
      title: 'Backend',
      detail: 'No source available',
      confidence: 'unknown',
      evidence: [],
      selection: 'none',
    },
  ],
};
function show() {
  const onDraft = vi.fn();
  render(
    <SWRConfig value={{ provider: () => new Map(), errorRetryCount: 0 }}>
      <ProductResearch workspace='/project' onClose={vi.fn()} onDraft={onDraft} />
    </SWRConfig>
  );
  return onDraft;
}
beforeEach(() => {
  vi.clearAllMocks();
  mocks.status.mockResolvedValue({ references: [reference] });
  mocks.save.mockImplementation(async ({ reference: saved }: { reference: ResearchReference }) => ({
    references: [{ ...saved, id: saved.id || 'new-ref' }],
  }));
  mocks.write.mockResolvedValue(undefined);
  vi.spyOn(Message, 'error').mockReturnValue({ close: vi.fn() });
});
afterEach(() => vi.restoreAllMocks());

describe('Research prompt persistence contract', () => {
  it.each(i18nConfig.supportedLanguages)('uses the skill-owned research paths for %s', (locale) => {
    const content = JSON.parse(
      readFileSync(resolve('packages/desktop/src/renderer/services/i18n/locales', locale, 'guid.json'), 'utf8')
    ) as { product: { research: { analyzePrompt: string } } };
    const prompt = content.product.research.analyzePrompt;
    expect(prompt).toContain('research/references.json');
    expect(prompt).toContain('research/reports/');
    expect(prompt).not.toContain('.product-workbench');
  });
});

describe('Product research interactions', () => {
  it('offers three enabled roles and switches only when selected', () => {
    const onSelect = vi.fn();
    render(
      <MemoryRouter>
        <ProductRoles
          selected='product-manager'
          available={['product-analyst', 'product-manager', 'product-developer']}
          onSelect={onSelect}
        />
      </MemoryRouter>
    );
    fireEvent.click(screen.getByRole('button', { name: 'guid.product.research.role' }));
    expect(onSelect).toHaveBeenCalledWith('product-analyst');
    expect(screen.getByRole('button', { name: 'guid.product.planRole' }).getAttribute('aria-pressed')).toBe('true');
  });
  it('keeps the add form out of the way once results exist', async () => {
    show();
    await screen.findByText('Example site');
    // The panel is opened to review and close out, so an empty "new reference"
    // form must not be the first thing on screen.
    expect(screen.queryByLabelText('guid.product.research.name')).toBeNull();
    fireEvent.click(screen.getByTestId('research-add-more'));
    expect(screen.getByLabelText('guid.product.research.name')).toBeTruthy();
  });
  it('opens straight on the add form when the project has no references yet', async () => {
    mocks.status.mockResolvedValue({ references: [] });
    show();
    expect(await screen.findByLabelText('guid.product.research.name')).toBeTruthy();
  });
  it('saves a purpose-scoped reference to the selected project', async () => {
    show();
    await screen.findByText('Example site');
    // Results exist, so the add form is behind the secondary button.
    fireEvent.click(screen.getByTestId('research-add-more'));
    fireEvent.change(screen.getByLabelText('guid.product.research.name'), { target: { value: 'Second site' } });
    fireEvent.change(screen.getByLabelText('guid.product.research.target'), {
      target: { value: 'https://second.example' },
    });
    fireEvent.change(screen.getByLabelText('guid.product.research.question'), { target: { value: 'Results flow' } });
    fireEvent.click(screen.getByRole('button', { name: 'guid.product.research.add' }));
    await waitFor(() =>
      expect(mocks.save).toHaveBeenCalledWith(
        expect.objectContaining({
          workspace: '/project',
          reference: expect.objectContaining({ kind: 'website', name: 'Second site', question: 'Results flow' }),
        })
      )
    );
    expect(await screen.findByText('Second site')).toBeTruthy();
  });
  it.each(['source', 'app', 'report'] as const)(
    'accepts a local %s reference through the existing picker',
    async (kind) => {
      mocks.choose.mockResolvedValue(['/local/reference']);
      show();
      await screen.findByText('Example site');
      fireEvent.click(screen.getByTestId('research-add-more'));
      fireEvent.click(screen.getByLabelText('guid.product.research.kind'));
      fireEvent.click(await screen.findByText(`guid.product.research.kinds.${kind}`));
      fireEvent.click(screen.getByRole('button', { name: 'guid.product.chooseFolder' }));
      await waitFor(() =>
        expect(screen.getByLabelText('guid.product.research.target')).toHaveValue('/local/reference')
      );
      fireEvent.change(screen.getByLabelText('guid.product.research.name'), { target: { value: 'Local reference' } });
      fireEvent.change(screen.getByLabelText('guid.product.research.question'), {
        target: { value: 'Inspect components' },
      });
      fireEvent.click(screen.getByRole('button', { name: 'guid.product.research.add' }));
      await waitFor(() =>
        expect(mocks.save).toHaveBeenCalledWith(
          expect.objectContaining({
            workspace: '/project',
            reference: expect.objectContaining({ kind, target: '/local/reference' }),
          })
        )
      );
    }
  );
  it('prevents invalid website references from being saved', async () => {
    show();
    await screen.findByText('Example site');
    fireEvent.click(screen.getByTestId('research-add-more'));
    for (const [label, value] of [
      ['name', 'Bad'],
      ['target', 'file:///private'],
      ['question', 'Flow'],
    ])
      fireEvent.change(screen.getByLabelText(`guid.product.research.${label}`), { target: { value } });
    fireEvent.click(screen.getByRole('button', { name: 'guid.product.research.add' }));
    expect(mocks.save).not.toHaveBeenCalled();
    expect(Message.error).toHaveBeenCalledWith('guid.product.research.invalidUrl');
  });
  it('starts analysis by switching role, not by typing a prompt for the user', async () => {
    const onDraft = show();
    fireEvent.click(await screen.findByRole('checkbox', { name: 'Example site' }));
    fireEvent.click(screen.getByRole('button', { name: 'guid.product.research.start' }));
    // The stage's instructions live in its rules, and the reference record stays
    // in the project files. Nothing is written into the send box on the user's
    // behalf; the selection is only a gate for this button.
    expect(onDraft).toHaveBeenCalledWith('product-analyst');
    expect(onDraft).toHaveBeenCalledTimes(1);
    expect(mocks.save).not.toHaveBeenCalled();
  });
  it('hands planning over as a role switch, leaving findings in the project files', async () => {
    const onDraft = show();
    await screen.findByText('Example site');
    expect(onDraft).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'guid.product.research.toPlan' }));
    // Rejected findings are filtered out by the button's own gate; whatever was
    // selected stays in research/references.json for the role to read.
    expect(onDraft).toHaveBeenCalledWith('product-manager');
    expect(onDraft).toHaveBeenCalledTimes(1);
  });
  it('shows one status line per reference and only reveals evidence on demand', async () => {
    show();
    await screen.findByText('Example site');
    expect(screen.queryByText('screenshot:login')).toBeNull();
    fireEvent.click(screen.getByTestId('research-toggle-ref-1'));
    expect(await screen.findByText('screenshot:login')).toBeTruthy();
  });
  it('persists a changed finding decision and uses it for planning', async () => {
    const onDraft = show();
    await screen.findByText('Example site');
    fireEvent.click(screen.getByTestId('research-toggle-ref-1'));
    fireEvent.click(screen.getByLabelText('guid.product.research.selection: Email login'));
    fireEvent.click(await screen.findByText('guid.product.research.selections.rejected'));
    await waitFor(() =>
      expect(mocks.save).toHaveBeenCalledWith(
        expect.objectContaining({
          workspace: '/project',
          reference: expect.objectContaining({
            findings: expect.arrayContaining([expect.objectContaining({ id: 'f1', selection: 'rejected' })]),
          }),
        })
      )
    );
    await waitFor(() => expect(screen.getByRole('button', { name: 'guid.product.research.toPlan' })).toBeDisabled());
    expect(onDraft).not.toHaveBeenCalled();
  });
  it('compares actual findings of selected references while preserving unknowns', async () => {
    mocks.status.mockResolvedValue({
      references: [reference, { ...reference, id: 'ref-2', name: 'Other app', findings: [] }],
    });
    show();
    fireEvent.click(await screen.findByRole('checkbox', { name: 'Example site' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Other app' }));
    fireEvent.click(screen.getByText('guid.product.research.compare'));
    const table = screen.getByRole('table');
    expect(table.textContent).toContain('Email login');
    expect(table.textContent).toContain('No source available');
    expect(table.textContent).toContain('guid.product.research.noFindings');
  });
  it('keeps saved evidence visible when saving a decision fails', async () => {
    mocks.save.mockRejectedValue(new Error('offline'));
    show();
    await screen.findByText('Example site');
    fireEvent.click(screen.getByTestId('research-toggle-ref-1'));
    fireEvent.click(screen.getByLabelText('guid.product.research.selection: Email login'));
    fireEvent.click(await screen.findByText('guid.product.research.selections.rejected'));
    await waitFor(() => expect(Message.error).toHaveBeenCalledWith('guid.product.research.saveError'));
    expect(screen.getByText('screenshot:login')).toBeTruthy();
  });
  it('refuses to close out while a reference is still being researched', async () => {
    mocks.status.mockResolvedValue({
      references: [reference, { ...reference, id: 'ref-2', name: 'Other app', status: 'analyzing', findings: [] }],
    });
    show();
    await screen.findByText('Example site');
    const closeout = within(screen.getByTestId('research-closeout'));
    expect(closeout.getByText('guid.product.research.closeoutBlocked')).toBeTruthy();
    expect(closeout.getByRole('button', { name: 'guid.product.research.closeoutOk' })).toBeDisabled();
  });
  it('writes the hand-off before closing out, and closes nothing when the write fails', async () => {
    vi.spyOn(Modal, 'confirm').mockImplementation((config) => {
      void config.onOk?.();
      return { close: vi.fn(), update: vi.fn() };
    });
    mocks.write.mockRejectedValue(new Error('denied'));
    const onDraft = show();
    await screen.findByText('Example site');
    fireEvent.click(screen.getByRole('button', { name: 'guid.product.research.closeoutOk' }));

    await waitFor(() => expect(Message.error).toHaveBeenCalledWith('guid.product.research.handoffFailed'));
    expect(mocks.write.mock.calls[0][0].data).toContain('已收口 1 个');
    expect(mocks.save).not.toHaveBeenCalled();
    expect(onDraft).not.toHaveBeenCalled();
  });
  it('rewrites the hand-off when a closed-out decision changes', async () => {
    mocks.status.mockResolvedValue({ references: [{ ...reference, status: 'completed' }] });
    show();
    await screen.findByText('Example site');
    fireEvent.click(screen.getByTestId('research-toggle-ref-1'));
    fireEvent.click(screen.getByLabelText('guid.product.research.selection: Email login'));
    fireEvent.click(await screen.findByText('guid.product.research.selections.rejected'));

    await waitFor(() => expect(mocks.write).toHaveBeenCalledTimes(1));
    const written = mocks.write.mock.calls[0][0];
    expect(written.path).toBe('/project/research/handoff.md');
    expect(written.data).toContain('## 四、已排除');
    expect(written.data).toContain('Email login');
  });
  it('shows a recoverable error when references cannot be loaded', async () => {
    mocks.status.mockRejectedValue(new Error('offline'));
    show();
    expect(await screen.findByRole('alert')).toBeTruthy();
    mocks.status.mockResolvedValue({ references: [reference] });
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'guid.workbench.retry' })));
    expect(await screen.findByText('Example site')).toBeTruthy();
  });
});
