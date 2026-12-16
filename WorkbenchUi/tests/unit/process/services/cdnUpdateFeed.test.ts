/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { describe, expect, it, vi } from 'vitest';
import type { UpdateInfo } from 'electron-updater';
import type { AppUpdater } from 'electron-updater/out/AppUpdater';
import type { ProviderRuntimeOptions } from 'electron-updater/out/providers/Provider';
import { CdnGenericProvider } from '@/process/services/cdnGenericProvider';
import { buildCdnFeedOptions, getConfiguredUpdateFeedUrl } from '@/process/services/updateFeed';

const makeRuntimeOptions = (): ProviderRuntimeOptions => ({
  isUseMultipleRangeRequest: true,
  platform: 'darwin',
  executor: {
    request: vi.fn(),
  } as unknown as ProviderRuntimeOptions['executor'],
});

describe('CDN update feed options', () => {
  it('builds a custom electron-updater provider pointed at the release CDN', () => {
    const options = buildCdnFeedOptions();

    expect(options?.provider).toBe('custom');
    expect(options?.url).toBe(getConfiguredUpdateFeedUrl());
    expect(options?.updateProvider).toBe(CdnGenericProvider);
  });
});

describe('CdnGenericProvider', () => {
  it('resolves relative update files under the version directory', () => {
    const provider = new CdnGenericProvider(
      {
        provider: 'custom',
        url: 'https://updates.example.test/releases',
      },
      {} as AppUpdater,
      makeRuntimeOptions()
    );

    const files = provider.resolveFiles({
      version: '2.1.14',
      files: [
        {
          url: 'WorkbenchUi-2.1.14-mac-arm64.dmg',
          sha512: 'sha512-value',
        },
      ],
      path: 'WorkbenchUi-2.1.14-mac-arm64.dmg',
      sha512: 'sha512-value',
      releaseDate: '2026-06-08T00:00:00.000Z',
    } satisfies UpdateInfo);

    expect(files[0]?.url.href).toBe('https://updates.example.test/releases/2.1.14/WorkbenchUi-2.1.14-mac-arm64.dmg');
  });
});

import { beforeEach as configureSourceBeforeEach, afterEach as resetSourceAfterEach } from 'vitest';
configureSourceBeforeEach(() => {
  vi.stubEnv('PM_WORKBENCH_UPDATE_FEED', 'https://updates.example.test/releases');
  vi.stubEnv('PM_WORKBENCH_UPDATE_REPO', 'example/workbench');
});
resetSourceAfterEach(() => vi.unstubAllEnvs());

describe('explicit update source', () => {
  it('has no implicit feed when none is configured', () => {
    vi.stubEnv('PM_WORKBENCH_UPDATE_FEED', '');
    expect(buildCdnFeedOptions()).toBeUndefined();
  });
  it.each(['http://updates.example.test/releases', 'https://user:password@updates.example.test/releases', 'not-a-url'])(
    'ignores unsafe feed %s',
    (url) => {
      vi.stubEnv('PM_WORKBENCH_UPDATE_FEED', url);
      expect(buildCdnFeedOptions()).toBeUndefined();
    }
  );
});
