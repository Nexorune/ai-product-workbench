/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { describe, expect, it } from 'vitest';
import {
  APP_DISPLAY_NAME,
  APP_MONOGRAM,
  BUTLER_DISPLAY_NAME,
  UPSTREAM_UPDATE_ENABLED,
  brandLocaleResource,
  replaceUpstreamBrand,
} from '@/common/branding';

describe('product-manager workbench branding', () => {
  it('uses the PM monogram for compact brand surfaces', () => {
    expect(APP_MONOGRAM).toBe('PM');
  });

  it('does not let the custom build install upstream releases', () => {
    expect(UPSTREAM_UPDATE_ENABLED).toBe(false);
  });

  it('replaces supported upstream display-name variants', () => {
    expect(replaceUpstreamBrand('WorkbenchUi / WorkbenchUI / Workbench UI / 产品经理工作台')).toBe(
      `${APP_DISPLAY_NAME} / ${APP_DISPLAY_NAME} / ${APP_DISPLAY_NAME} / ${APP_DISPLAY_NAME}`
    );
  });

  it('uses the product-manager name for the built-in butler', () => {
    expect(replaceUpstreamBrand('WorkbenchUi管家 / WorkbenchUI Butler')).toBe(`${BUTLER_DISPLAY_NAME} / ${BUTLER_DISPLAY_NAME}`);
  });

  it('brands nested locale resources without changing their shape', () => {
    expect(
      brandLocaleResource({
        title: 'WorkbenchUi',
        notices: ['Restart WorkbenchUI', { description: 'About Workbench UI' }],
      })
    ).toEqual({
      title: APP_DISPLAY_NAME,
      notices: [`Restart ${APP_DISPLAY_NAME}`, { description: `About ${APP_DISPLAY_NAME}` }],
    });
  });

  it('preserves URLs and lowercase compatibility identifiers', () => {
    const source = 'See https://example.com/产品经理工作台 and restart workbench-browser.';
    expect(replaceUpstreamBrand(source)).toBe(source);
  });

  it('normalizes update and official-content labels with the rest of the interface', () => {
    const resources = brandLocaleResource({
      'zh-CN': {
        update: { migration: { signature: 'WorkbenchUi 团队' } },
        settings: {
          officialAssistantsHint: '官方助手由 WorkbenchUi 持续维护',
          skillsHub: { officialHint: 'WorkbenchUi 官方内置的技能' },
        },
      },
    });

    expect(resources['zh-CN'].update.migration.signature).toBe(`${APP_DISPLAY_NAME} 团队`);
    expect(resources['zh-CN'].settings.officialAssistantsHint).toContain(APP_DISPLAY_NAME);
    expect(resources['zh-CN'].settings.skillsHub.officialHint).toContain(APP_DISPLAY_NAME);
  });
});
