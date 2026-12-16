import React from 'react';
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Same minimal bridge surface as previewContext.dom.test.tsx: the provider wires
// stream subscriptions on mount, nothing else is needed for tab bookkeeping.
vi.mock('@/common', () => ({
  ipcBridge: {
    fileStream: { contentUpdate: { on: () => () => {} } },
    preview: { open: { on: () => () => {} } },
    fs: {
      writeFile: { invoke: async () => true },
      getFileMetadata: { invoke: async () => null },
      readFile: { invoke: async () => null },
      getImageBase64: { invoke: async () => null },
    },
  },
}));

import {
  PreviewProvider,
  usePreviewContext,
  type PreviewContextValue,
} from '@/renderer/pages/conversation/Preview/context/PreviewContext';
import { MAX_BROWSER_TABS } from '@/renderer/pages/conversation/Preview/browser/constants';

let ctx: PreviewContextValue;
const Probe: React.FC = () => {
  ctx = usePreviewContext();
  return null;
};

const mount = (): void => {
  render(
    <PreviewProvider>
      <Probe />
    </PreviewProvider>
  );
};

const open = (url: string): void => {
  act(() => ctx.openBrowserTab(url));
};

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('browser tab cap notice', () => {
  it('fires once per episode and never repeats on its own', () => {
    mount();

    for (let index = 0; index < MAX_BROWSER_TABS; index += 1) open(`https://example.com/${index}`);
    expect(ctx.tabs).toHaveLength(MAX_BROWSER_TABS);
    // Filling the browser is not an event; overflowing it is.
    expect(ctx.browserTabLimitHitAt).toBeNull();

    open('https://example.com/overflow');
    expect(ctx.browserTabLimitHitAt).not.toBeNull();
    // The overflow reuses the oldest tab instead of growing the list.
    expect(ctx.tabs).toHaveLength(MAX_BROWSER_TABS);

    // Shown, therefore consumed: reopening the panel must not replay it.
    act(() => ctx.acknowledgeBrowserTabLimit());
    expect(ctx.browserTabLimitHitAt).toBeNull();

    // Still full. Every further open stays silent — this is the "老是弹" case.
    open('https://example.com/again');
    open('https://example.com/again-2');
    expect(ctx.browserTabLimitHitAt).toBeNull();
    expect(ctx.tabs).toHaveLength(MAX_BROWSER_TABS);
  });

  it('speaks again only after a tab is freed and the browser fills up anew', () => {
    mount();

    for (let index = 0; index < MAX_BROWSER_TABS; index += 1) open(`https://example.com/${index}`);
    open('https://example.com/overflow');
    act(() => ctx.acknowledgeBrowserTabLimit());

    // Free one slot: the episode is over.
    const oldest = ctx.tabs[0].id;
    act(() => ctx.closeTab(oldest));
    expect(ctx.browserTabLimitHitAt).toBeNull();

    open('https://example.com/refill');
    expect(ctx.browserTabLimitHitAt).toBeNull();
    open('https://example.com/refill-2');
    expect(ctx.browserTabLimitHitAt).not.toBeNull();
  });
});
