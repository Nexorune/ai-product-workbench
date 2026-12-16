/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { CdnGenericProvider } from './cdnGenericProvider';
import type { CdnGenericProviderConfiguration } from './cdnGenericProvider';

/** Only an explicitly configured HTTPS feed may be used for application updates. */
export function getConfiguredUpdateFeedUrl(): string | undefined {
  const raw = process.env.PM_WORKBENCH_UPDATE_FEED?.trim();
  if (!raw) return undefined;
  try {
    const url = new URL(raw);
    if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) return undefined;
    return url.toString().replace(/\/+$/, '');
  } catch {
    return undefined;
  }
}

export type CdnFeedOptions = CdnGenericProviderConfiguration & {
  updateProvider: typeof CdnGenericProvider;
};

export function buildCdnFeedOptions(): CdnFeedOptions | undefined {
  const url = getConfiguredUpdateFeedUrl();
  if (!url) return undefined;
  return {
    provider: 'custom',
    url,
    updateProvider: CdnGenericProvider,
  };
}
