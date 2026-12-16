/**
 * 「继续项目」以前读的是 localStorage 里的最近目录，和左侧「项目」列表是两套
 * 数据：左侧已经归档的项目，这里还留着；删掉的目录也清不掉。现在两边共用
 * 同一份 groupedHistory，所以这里锁住三件事：列表只取项目分组、点击把项目
 * 目录交出去、没有项目时给出空提示而不是一片空白。
 */
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import React from 'react';
import ProductEntry from '@/renderer/pages/guid/ProductWorkbench/ProductEntry';

type FakeProject = { workspace: string; name: string; count?: number };

const mocks = vi.hoisted(() => ({
  timelineSections: [] as unknown[],
}));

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

vi.mock('@/renderer/hooks/context/ConversationHistoryContext', () => ({
  useConversationHistoryContext: () => ({
    groupedHistory: { pinnedConversations: [], timelineSections: mocks.timelineSections },
  }),
}));

vi.mock('@/renderer/pages/guid/ProductWorkbench/ProductResearch', () => ({ default: () => null }));
vi.mock('@/renderer/pages/guid/ProductWorkbench/ProductProgress', () => ({ default: () => null }));

/** Build the same shape the sidebar consumes: workspace groups plus loose conversations. */
const sectionsFor = (projects: FakeProject[]) => [
  {
    timeline: 'recents',
    items: [
      ...projects.map((project) => ({
        type: 'workspace' as const,
        time: 1,
        workspaceGroup: {
          workspace: project.workspace,
          display_name: project.name,
          conversations: Array.from({ length: project.count ?? 1 }, (_, index) => ({
            id: `${project.workspace}-${index}`,
          })),
        },
      })),
      { type: 'conversation' as const, time: 0, conversation: { id: 'loose', name: 'loose-conversation' } },
    ],
  },
];

const renderEntry = (onSelect = vi.fn()) => {
  render(<ProductEntry workspace='' onSelect={onSelect} onPlan={vi.fn()} selectedRole='product-manager' />);
  return onSelect;
};

const openDropdown = async () => {
  fireEvent.click(screen.getByText('guid.product.continueProject'));
  await screen.findByRole('menu');
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.timelineSections = [];
});

describe('ProductEntry 的继续项目列表', () => {
  it('列出侧边栏项目分组里的每一个项目，不含散装对话', async () => {
    mocks.timelineSections = sectionsFor([
      { workspace: '/Users/me/ChatGPT/写作', name: '写作' },
      { workspace: '/Users/me/ChatGPT/标准', name: '标准' },
      { workspace: '/Users/me/ChatGPT/geo-web', name: 'geo-web' },
    ]);

    renderEntry();
    await openDropdown();

    expect(await screen.findByText('写作')).toBeTruthy();
    expect(screen.getByText('标准')).toBeTruthy();
    expect(screen.getByText('geo-web')).toBeTruthy();
    // A conversation without its own workspace belongs in "conversations", not here.
    expect(screen.queryByText('loose-conversation')).toBeNull();
  });

  it('点击项目把它的目录交给上层，而不是菜单里的其他动作', async () => {
    mocks.timelineSections = sectionsFor([{ workspace: '/Users/me/ChatGPT/标准', name: '标准' }]);
    const onSelect = renderEntry();

    await openDropdown();
    fireEvent.click(await screen.findByText('标准'));

    expect(onSelect).toHaveBeenCalledWith('/Users/me/ChatGPT/标准');
  });

  it('没有项目时显示空提示，只留下打开文件夹', async () => {
    mocks.timelineSections = [];

    renderEntry();
    await openDropdown();

    expect(await screen.findByText('guid.product.noProjects')).toBeTruthy();
    expect(screen.getByText('guid.product.openFolder')).toBeTruthy();
  });
});
