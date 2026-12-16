import ProductProgress, { productStage } from '@/renderer/pages/guid/ProductWorkbench/ProductProgress';
import type { ProductRecord } from '@/common/types/project';
import React from 'react';
import { Message } from '@arco-design/web-react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SWRConfig } from 'swr';
import type { IDirOrFile } from '@/common/adapter/ipcBridge';
import ProductWorkbench from '@/renderer/pages/guid/ProductWorkbench';
import {
  collectDeliverables,
  normalizeDeliverableEntries,
} from '@/renderer/pages/guid/ProductWorkbench/ProductDeliverables';

const mocks = vi.hoisted(() => ({
  list: vi.fn(),
  status: vi.fn(),
  confirm: vi.fn(),
  choose: vi.fn(),
  preview: vi.fn(),
  resolve: vi.fn(),
  message: vi.fn(),
}));
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
vi.mock('@/common', () => ({
  ipcBridge: {
    product: { status: { invoke: mocks.status }, confirm: { invoke: mocks.confirm } },
    fs: { getFilesByDir: { invoke: mocks.list } },
    dialog: { showOpen: { invoke: mocks.choose } },
  },
}));
vi.mock('@/renderer/components/workspace', () => ({ addRecentWorkspace: vi.fn() }));
vi.mock('@/renderer/pages/conversation/Preview', () => ({
  PreviewPanel: () => null,
  PreviewProvider: ({ children }: { children: React.ReactNode }) => children,
  usePreviewContext: () => ({ openPreview: mocks.preview, closePreview: vi.fn(), isOpen: false }),
}));
vi.mock('@/renderer/components/Markdown', () => ({
  // These tests cover project status and confirmation flow, not typesetting.
  default: ({ children }: { children: string }) => <div data-testid='markdown-view'>{children}</div>,
}));
vi.mock('@/renderer/utils/file/previewPayload', () => ({ resolvePreviewPayload: mocks.resolve }));

const file = (name: string): IDirOrFile => ({
  name,
  fullPath: `/project/${name}`,
  relativePath: name,
  isFile: true,
  isDir: false,
});
const renderWorkspace = (workspace = '', overrides = {}) => {
  const onStart = vi.fn();
  const onWorkspaceChange = vi.fn();
  const onConfigure = vi.fn();
  render(
    <SWRConfig value={{ provider: () => new Map(), errorRetryCount: 0 }}>
      <ProductWorkbench
        workspace={workspace}
        onStart={onStart}
        onWorkspaceChange={onWorkspaceChange}
        onConfigure={onConfigure}
        needsModel={false}
        {...overrides}
      >
        <div>existing-composer</div>
      </ProductWorkbench>
    </SWRConfig>
  );
  return { onStart, onWorkspaceChange, onConfigure };
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(Message, 'success').mockReturnValue({ close: vi.fn() });
  vi.spyOn(Message, 'error').mockReturnValue({ close: vi.fn() });
  mocks.list.mockResolvedValue([]);
  mocks.choose.mockResolvedValue([]);
  mocks.resolve.mockResolvedValue({ content: '# Real document', oversized: false });
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe('Product workspace', () => {
  it('keeps the new task focused on input until a project is selected', () => {
    renderWorkspace();
    expect(screen.queryByText('guid.workbench.filters.documents')).not.toBeInTheDocument();
    expect(mocks.list).not.toHaveBeenCalled();
    expect(screen.getByText('existing-composer')).toBeVisible();
  });
  it('offers product starter prompts without automatically sending them', () => {
    const { onStart } = renderWorkspace();
    fireEvent.click(screen.getByRole('button', { name: /guid.workbench.starters.idea.title/ }));
    expect(onStart).toHaveBeenCalledWith('guid.workbench.starters.idea.prompt', 'product-manager');
    expect(screen.getByText('existing-composer')).toBeVisible();
  });
  it('preserves the draft workspace when the folder picker is cancelled', async () => {
    const { onWorkspaceChange } = renderWorkspace();
    fireEvent.click(screen.getAllByRole('button', { name: 'guid.workbench.chooseProject' })[0]);
    await waitFor(() => expect(mocks.choose).toHaveBeenCalled());
    expect(onWorkspaceChange).not.toHaveBeenCalled();
  });
  it('uses the chosen folder as the project workspace', async () => {
    mocks.choose.mockResolvedValue(['/project']);
    const { onWorkspaceChange } = renderWorkspace();
    fireEvent.click(screen.getAllByRole('button', { name: 'guid.workbench.chooseProject' })[0]);
    await waitFor(() => expect(onWorkspaceChange).toHaveBeenCalledWith('/project'));
  });
  it('keeps model setup accessible when the product assistant has no model', () => {
    const { onConfigure } = renderWorkspace('', { needsModel: true });
    fireEvent.click(screen.getByRole('button', { name: /guid.workbench.configure/ }));
    expect(onConfigure).toHaveBeenCalledOnce();
  });
  it('filters actual project documents and previews', async () => {
    mocks.list.mockResolvedValue([file('PRD.md'), file('prototype.html')]);
    renderWorkspace('/project');
    await screen.findByText('PRD.md');
    fireEvent.click(screen.getByRole('button', { name: 'guid.workbench.filters.documents' }));
    expect(screen.getByText('PRD.md')).toBeVisible();
    expect(screen.queryByText('prototype.html')).not.toBeInTheDocument();
  });
  it('shows a load failure rather than claiming the project has no files', async () => {
    mocks.list.mockRejectedValue(new Error('Cannot read folder'));
    renderWorkspace('/project');
    expect(await screen.findByText('guid.workbench.loadError')).toBeVisible();
    expect(screen.queryByText('guid.workbench.emptyFiles')).not.toBeInTheDocument();
  });
  it('passes an actual file through the existing safe preview loader', async () => {
    mocks.list.mockResolvedValue([file('PRD.md')]);
    renderWorkspace('/project');
    await screen.findByText('PRD.md');
    fireEvent.click(screen.getByRole('button', { name: /PRD.md/ }));
    await waitFor(() =>
      expect(mocks.preview).toHaveBeenCalledWith(
        '# Real document',
        'markdown',
        expect.objectContaining({ fileRef: { kind: 'local', path: '/project/PRD.md' }, editable: false })
      )
    );
  });
  it('does not reuse previous project files when the selected project changes', async () => {
    mocks.list.mockResolvedValueOnce([file('PRD.md')]).mockResolvedValueOnce([]);
    const { rerender } = render(
      <SWRConfig value={{ provider: () => new Map(), errorRetryCount: 0 }}>
        <ProductWorkbench
          workspace='/project'
          onWorkspaceChange={vi.fn()}
          onStart={vi.fn()}
          onConfigure={vi.fn()}
          needsModel={false}
        >
          composer
        </ProductWorkbench>
      </SWRConfig>
    );
    await screen.findByText('PRD.md');
    await act(async () =>
      rerender(
        <SWRConfig value={{ provider: () => new Map(), errorRetryCount: 0 }}>
          <ProductWorkbench
            workspace='/other'
            onWorkspaceChange={vi.fn()}
            onStart={vi.fn()}
            onConfigure={vi.fn()}
            needsModel={false}
          >
            composer
          </ProductWorkbench>
        </SWRConfig>
      )
    );
    await screen.findByText('guid.workbench.emptyFiles');
    expect(screen.queryByText('PRD.md')).not.toBeInTheDocument();
  });
});

describe('Project file collection', () => {
  it('handles wrapped trees while excluding non-previewable binaries', () => {
    const root: IDirOrFile = {
      name: 'project',
      relativePath: '',
      fullPath: '/project',
      isDir: true,
      isFile: false,
      children: [file('PRD.md'), file('app.exe')],
    };
    expect(collectDeliverables([root]).map((item) => item.name)).toEqual(['PRD.md']);
  });
  it('accepts the real snake_case REST response and preserves the file identity', () => {
    const entries = normalizeDeliverableEntries([
      { name: 'PRD.md', full_path: '/project/PRD.md', relative_path: 'PRD.md', is_file: true, is_dir: false },
    ]);
    expect(collectDeliverables(entries)[0]).toEqual(file('PRD.md'));
  });
  it('rejects a malformed directory response instead of displaying a false empty state', () => {
    expect(() => normalizeDeliverableEntries(null)).toThrow('Invalid project directory response');
  });
  it('handles an empty directory without manufacturing deliverables', () => {
    expect(collectDeliverables([])).toEqual([]);
  });
});

const registered: ProductRecord = {
  version: 2,
  confirmed_version: null,
  spec_current: true,
  spec: {
    prd: { path: 'PRD.md', content: 'Actual product requirements', sha256: 'a' },
    acceptance: { path: 'ACCEPTANCE.md', content: 'Actual acceptance criteria', sha256: 'b' },
  },
};
describe('product progress evidence', () => {
  it('does not treat an old confirmation as valid after the document changes', () => {
    expect(productStage({ ...registered, confirmed_version: 2, spec_current: false })).toBe('changed');
  });
  it('ignores evidence from previous requirement versions', () => {
    expect(
      productStage({
        ...registered,
        confirmed_version: 2,
        evidence: [{ version: 1, kind: 'test', status: 'passed', detail: 'old', at: '' }],
      })
    ).toBe('ready');
  });
  it('uses the latest result for each evidence kind', () => {
    expect(
      productStage({
        ...registered,
        confirmed_version: 2,
        evidence: [
          { version: 2, kind: 'test', status: 'passed', detail: 'old', at: '' },
          { version: 2, kind: 'test', status: 'failed', detail: 'regression', at: '' },
        ],
      })
    ).toBe('blocked');
  });
  it('requires document review before explicit confirmation', async () => {
    mocks.status.mockResolvedValue(registered);
    mocks.confirm.mockResolvedValue({ ...registered, confirmed_version: 2 });
    render(
      <SWRConfig value={{ provider: () => new Map(), errorRetryCount: 0 }}>
        <ProductProgress workspace='/project' onClose={vi.fn()} onPlan={vi.fn()} />
      </SWRConfig>
    );
    await screen.findByText('Actual product requirements');
    const confirm = screen.getByRole('button', { name: 'guid.product.confirmVersion' });
    expect(confirm).toBeDisabled();
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(confirm);
    await waitFor(() => expect(mocks.confirm).toHaveBeenCalledWith({ workspace: '/project', version: 2 }));
  });
  it('shows read errors instead of inventing project status', async () => {
    mocks.status.mockRejectedValue(new Error('failed'));
    render(
      <SWRConfig value={{ provider: () => new Map(), errorRetryCount: 0 }}>
        <ProductProgress workspace='/broken' onClose={vi.fn()} onPlan={vi.fn()} />
      </SWRConfig>
    );
    expect(await screen.findByRole('alert')).toHaveTextContent('guid.product.loadError');
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
  });
  it('keeps the status row outside the scroll area and offers section jumps', async () => {
    mocks.status.mockResolvedValue({
      ...registered,
      confirmed_version: 2,
      decisions: { scope: { value: 'macOS only', source: 'chat' } },
    });
    render(
      <SWRConfig value={{ provider: () => new Map(), errorRetryCount: 0 }}>
        <ProductProgress workspace='/project' onClose={vi.fn()} onPlan={vi.fn()} />
      </SWRConfig>
    );
    await screen.findByText('Actual product requirements');
    const scroll = screen.getByTestId('product-progress-scroll');
    // A long document must not push the project name / stage / refresh away.
    expect(scroll.contains(screen.getByRole('button', { name: 'guid.workbench.refresh' }))).toBe(false);
    const nav = screen.getByRole('navigation', { name: 'guid.product.sectionNav' });
    expect(within(nav).getByRole('button', { name: 'guid.workbench.filters.documents' })).toBeInTheDocument();
    expect(within(nav).getByRole('button', { name: 'guid.product.decisions' })).toBeInTheDocument();
    const evidence = within(nav).getByRole('button', { name: 'guid.product.evidence' });
    expect(evidence).toBeInTheDocument();
    // jsdom has no layout, so the jump must be a no-op rather than throwing.
    fireEvent.click(evidence);
  });
  it('targets the workflow map instead of documents when the staged flow is on', async () => {
    mocks.status.mockResolvedValue({
      ...registered,
      confirmed_version: 2,
      workflow: {
        version: 2,
        revision: 1,
        current_stage: 'requirements',
        stages: {},
      },
      workflow_current: true,
    });
    render(
      <SWRConfig value={{ provider: () => new Map(), errorRetryCount: 0 }}>
        <ProductProgress workspace='/project' onClose={vi.fn()} onPlan={vi.fn()} />
      </SWRConfig>
    );
    const nav = await screen.findByRole('navigation', { name: 'guid.product.sectionNav' });
    expect(within(nav).getByRole('button', { name: 'guid.product.workflow.title' })).toBeInTheDocument();
    expect(within(nav).queryByRole('button', { name: 'guid.workbench.filters.documents' })).toBeNull();
  });
});
