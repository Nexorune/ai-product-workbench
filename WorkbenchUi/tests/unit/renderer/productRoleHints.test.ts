/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { describe, expect, it } from 'vitest';
import {
  isProductRole,
  resolveProductRoleHintKey,
} from '@/renderer/pages/guid/ProductWorkbench/roleHints';

/**
 * 背景：首页输入卡页脚那行角色提示参与布局，而首页是垂直居中的
 * （`.guidContainer` justify-content: center）。一旦某个角色没有提示，
 * 切换角色时页脚高度 0 ↔ 26px 变化，整块内容就会上下跳 13px。
 * 所以这里把「三个角色都恒有一行」钉成测试。
 */
describe('resolveProductRoleHintKey', () => {
  const PRODUCT_ROLES = ['product-analyst', 'product-manager', 'product-developer'] as const;

  it('gives every product role a hint so the footer height never changes on role switch', () => {
    for (const role of PRODUCT_ROLES) {
      const key = resolveProductRoleHintKey(role, true);
      expect(key, `${role} must render a hint row`).toBeTruthy();
      expect(typeof key).toBe('string');
    }
  });

  it('keeps a hint for every role even before a project folder is chosen', () => {
    for (const role of PRODUCT_ROLES) {
      expect(resolveProductRoleHintKey(role, false), `${role} without workspace`).toBeTruthy();
    }
  });

  it('points the analyst at the reference panel only when a project exists', () => {
    expect(resolveProductRoleHintKey('product-analyst', true)).toBe('guid.product.research.entryHint');
    // 没有项目时「参考产品研究」是禁用态，提示改成先去选项目。
    expect(resolveProductRoleHintKey('product-analyst', false)).toBe('guid.product.research.storageHint');
  });

  it('uses the dedicated planning / building hints', () => {
    expect(resolveProductRoleHintKey('product-manager', true)).toBe('guid.product.planHint');
    expect(resolveProductRoleHintKey('product-manager', false)).toBe('guid.product.planHint');
    expect(resolveProductRoleHintKey('product-developer', true)).toBe('guid.product.buildHint');
    expect(resolveProductRoleHintKey('product-developer', false)).toBe('guid.product.buildHint');
  });

  it('returns null for non-product selections so other pages keep no empty strip', () => {
    expect(resolveProductRoleHintKey(null, true)).toBeNull();
    expect(resolveProductRoleHintKey(undefined, true)).toBeNull();
    expect(resolveProductRoleHintKey('', true)).toBeNull();
    expect(resolveProductRoleHintKey('bare:8e1acf31', true)).toBeNull();
  });
});

describe('isProductRole', () => {
  it('accepts only the three product role ids', () => {
    expect(isProductRole('product-analyst')).toBe(true);
    expect(isProductRole('product-manager')).toBe(true);
    expect(isProductRole('product-developer')).toBe(true);
    expect(isProductRole('bare:abc')).toBe(false);
    expect(isProductRole(null)).toBe(false);
  });
});
