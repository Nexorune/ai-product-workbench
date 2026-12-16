/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * 首页三个产品角色在输入卡页脚里各自的一行提示。
 *
 * 为什么必须「每个角色都有一行」：这行提示在 `ProductEntry` 的页脚里参与布局，
 * 而首页 `.guidContainer` 是 `justify-content: center` 垂直居中的。原先只有
 * 「拆解产品」渲染它，切换角色时页脚高度 0 ↔ 26px 来回变，整块内容就会上下跳
 * 13px（窗口窄到换行时 23px）。所以这里把「哪个角色显示哪条提示」收敛成一个
 * 纯函数：三个角色恒有返回值，只有非产品角色才返回 null（此时页面本来就不显示
 * 角色切换器，不存在对比）。
 */
export type ProductRoleId = 'product-analyst' | 'product-manager' | 'product-developer';

const PRODUCT_ROLE_IDS = new Set<string>(['product-analyst', 'product-manager', 'product-developer']);

export const isProductRole = (role: string | null | undefined): role is ProductRoleId =>
  Boolean(role) && PRODUCT_ROLE_IDS.has(role as string);

/**
 * 解析当前角色要显示的提示文案 key。
 *
 * @param role 当前选中的助手 id（`guid.product.*` 三个角色之一）
 * @param hasWorkspace 是否已选择项目文件夹；未选项目时拆解角色提示「选择项目」
 *   而不是提示去看「参考产品研究」——后者在无项目时是禁用态。
 * @returns i18n key；非产品角色返回 null（不渲染提示行）
 */
export function resolveProductRoleHintKey(
  role: string | null | undefined,
  hasWorkspace: boolean
): string | null {
  switch (role) {
    case 'product-analyst':
      return hasWorkspace ? 'guid.product.research.entryHint' : 'guid.product.research.storageHint';
    case 'product-manager':
      return 'guid.product.planHint';
    case 'product-developer':
      return 'guid.product.buildHint';
    default:
      return null;
  }
}
