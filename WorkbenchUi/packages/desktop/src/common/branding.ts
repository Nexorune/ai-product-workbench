/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/** The customer-facing name shown throughout the desktop app and WebUI. */
export const APP_DISPLAY_NAME = 'AI 产品工坊';

/** Compact mark used where the full product name does not fit. */
export const APP_MONOGRAM = 'PM';

/** Display name for the built-in assistant while retaining its compatibility id. */
export const BUTLER_DISPLAY_NAME = '产品经理助手';

/** Custom builds must not replace themselves with an upstream release. */
export const UPSTREAM_UPDATE_ENABLED = false;

const UPSTREAM_BRAND_PATTERN = /https?:\/\/[^\s"'<>]+|Workbench UI|WorkbenchUI|WorkbenchUi|产品经理工作台/g;
const UPSTREAM_BUTLER_PATTERN = /(?:Workbench UI|WorkbenchUI|WorkbenchUi)\s*(?:管家|Butler)/g;

/**
 * Normalize legacy display copy while preserving technical URLs.
 * Lowercase technical identifiers such as `workbench-browser` are intentionally
 * left alone because they are compatibility contracts, not display branding.
 */
export function replaceUpstreamBrand(text: string): string {
  return text
    .replace(UPSTREAM_BUTLER_PATTERN, BUTLER_DISPLAY_NAME)
    .replace(UPSTREAM_BRAND_PATTERN, (match) =>
      match.startsWith('http://') || match.startsWith('https://') ? match : APP_DISPLAY_NAME
    );
}

/** Apply the display brand to every imported locale string. */
const brandLocaleValue = <T>(value: T): T => {
  if (typeof value === 'string') return replaceUpstreamBrand(value) as T;
  if (Array.isArray(value)) return value.map((item) => brandLocaleValue(item)) as T;
  if (typeof value === 'object' && value !== null) {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, brandLocaleValue(item)])) as T;
  }
  return value;
};

export function brandLocaleResource<T>(value: T): T {
  return brandLocaleValue(value);
}
