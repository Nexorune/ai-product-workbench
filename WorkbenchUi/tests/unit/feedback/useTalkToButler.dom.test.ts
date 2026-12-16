/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * useTalkToButler 是所有「通过对话……」入口背后的同一个跳转契约。
 * 这两条断言锁住分叉：报错卡片的「找管家排查」要走 `instant`（落到「即时任务」），
 * 其余入口仍然把管家助手钉在首页。
 */
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  list: vi.fn(),
  setState: vi.fn(),
  globalNavigate: vi.fn(),
  mutate: vi.fn(),
}));

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock('@/common', () => ({
  ipcBridge: {
    assistants: {
      list: { invoke: mocks.list },
      setState: { invoke: mocks.setState },
    },
  },
}));

vi.mock('@/renderer/utils/navigation', () => ({
  globalNavigate: mocks.globalNavigate,
}));

vi.mock('swr', () => ({
  mutate: mocks.mutate,
  useSWR: () => ({ data: undefined, mutate: mocks.mutate }),
}));

vi.mock('@arco-design/web-react', () => ({
  Message: { success: vi.fn(), error: vi.fn() },
}));

vi.mock('@/common/branding', () => ({
  replaceUpstreamBrand: (text: string) => text,
}));

import { useTalkToButler } from '@/renderer/hooks/assistant/useTalkToButler';

beforeEach(() => {
  vi.clearAllMocks();
});

describe('useTalkToButler', () => {
  it('instant 入口不解析管家，直接带着即时任务意图去首页', async () => {
    const { result } = renderHook(() => useTalkToButler());

    await act(async () => {
      await result.current({ prompt: '报错内容', instant: true });
    });

    expect(mocks.globalNavigate).toHaveBeenCalledWith('/guid', {
      state: { instantMode: true, prefillPrompt: '报错内容', prefillFiles: undefined },
    });
    // 即时任务自己挑一个就绪的 agent，这里顺手解析管家的那个副作用不该发生。
    expect(mocks.list).not.toHaveBeenCalled();
  });

  it('普通入口仍然把管家助手钉在首页', async () => {
    mocks.list.mockResolvedValue([{ id: 'aionui-assistant', enabled: true }]);
    const { result } = renderHook(() => useTalkToButler());

    await act(async () => {
      await result.current({ prompt: '添加模型' });
    });

    expect(mocks.globalNavigate).toHaveBeenCalledWith('/guid', {
      state: { selectedAssistantId: 'aionui-assistant', prefillPrompt: '添加模型', prefillFiles: undefined },
    });
  });
});
