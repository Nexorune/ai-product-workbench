/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { ipcBridge } from '@/common';
import { UPSTREAM_UPDATE_ENABLED } from '@/common/branding';
import i18n, { i18nReady } from '@process/services/i18n';
import type { MenuItemConstructorOptions } from 'electron';
import { Menu, app } from 'electron';

/**
 * Translate a menu label, falling back to the supplied default when the key is
 * missing (main-process i18n may still be initialising on very early builds).
 */
function menuLabel(key: string, fallback: string): string {
  const value = i18n.t(`common.${key}`);
  return typeof value === 'string' && value.length > 0 && value !== `common.${key}` ? value : fallback;
}

export async function setupApplicationMenu(): Promise<void> {
  const isMac = process.platform === 'darwin';

  // Wait for the main-process i18n so top-level labels follow the app language.
  await i18nReady;

  const template: MenuItemConstructorOptions[] = [];

  if (isMac) {
    template.push({
      label: app.name,
      submenu: [
        { role: 'about' },
        { type: 'separator' },
        { role: 'services' },
        { type: 'separator' },
        { role: 'hide' },
        { role: 'hideOthers' },
        { role: 'unhide' },
        { type: 'separator' },
        { role: 'quit' },
      ],
    });
  }

  template.push({
    label: menuLabel('menuEdit', '编辑'),
    submenu: [
      { role: 'undo' },
      { role: 'redo' },
      { type: 'separator' },
      { role: 'cut' },
      { role: 'copy' },
      { role: 'paste' },
      ...(isMac
        ? ([{ role: 'pasteAndMatchStyle' }, { role: 'delete' }, { role: 'selectAll' }] as MenuItemConstructorOptions[])
        : ([{ role: 'delete' }, { type: 'separator' }, { role: 'selectAll' }] as MenuItemConstructorOptions[])),
    ],
  });

  template.push({
    label: menuLabel('menuView', '视图'),
    submenu: [
      { role: 'reload' },
      { role: 'forceReload' },
      { role: 'toggleDevTools' },
      { type: 'separator' },
      { role: 'resetZoom' },
      { role: 'zoomIn' },
      { role: 'zoomOut' },
      { type: 'separator' },
      { role: 'togglefullscreen' },
    ],
  });

  if (UPSTREAM_UPDATE_ENABLED) {
    template.push({
      label: menuLabel('menuHelp', '帮助'),
      submenu: [
        {
          label: menuLabel('menuCheckUpdates', '检查更新…'),
          click: () => {
            ipcBridge.update.open.emit({ source: 'menu' });
          },
        },
      ],
    });
  }

  const menu = Menu.buildFromTemplate(template);
  Menu.setApplicationMenu(menu);
}
