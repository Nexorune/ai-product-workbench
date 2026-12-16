/**
 * A product stage is only a stage if its skill is attached. These tests pin the
 * gate that used to be missing: resolve the skill before creating, and refuse
 * when the role's own configuration does not contain it.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AssistantDetail } from '@/common/types/agent/assistantTypes';
import {
  isProductRole,
  missingRequiredSkills,
  productRoleId,
  readConversationSkills,
  requiredSkillsOf,
  resolveProductRoleSkills,
} from '@/renderer/pages/guid/ProductWorkbench/roleBinding';

const state = vi.hoisted(() => ({ get: vi.fn() }));

vi.mock('@/common', () => ({
  ipcBridge: {
    assistants: { get: { invoke: state.get } },
  },
}));

const stageDetail = (skills: string[]) =>
  ({
    defaults: {
      model: { mode: 'auto' },
      permission: { mode: 'auto' },
      thought_level: { mode: 'auto' },
      skills: { mode: 'fixed', value: skills },
      mcps: { mode: 'auto' },
    },
    capabilities: { default_disabled_builtin_skill_ids: [] },
    preferences: {},
  }) as unknown as AssistantDetail;

describe('roleBinding', () => {
  beforeEach(() => {
    state.get.mockReset();
  });

  it('knows which ids are stages and what each one cannot run without', () => {
    expect(isProductRole('product-manager')).toBe(true);
    expect(productRoleId('builtin-product-manager')).toBe('product-manager');
    expect(isProductRole('a0dfb1ec')).toBe(false);
    expect(isProductRole(null)).toBe(false);
    expect(requiredSkillsOf('product-analyst')).toEqual(['product-research']);
    expect(requiredSkillsOf('product-manager')).toEqual(['product-lifecycle']);
  });

  it('reports the skill a stage is missing instead of silently accepting it', () => {
    expect(missingRequiredSkills('product-manager', ['product-lifecycle'])).toEqual([]);
    expect(missingRequiredSkills('product-manager', ['product-research'])).toEqual(['product-lifecycle']);
    expect(missingRequiredSkills('product-manager', [])).toEqual(['product-lifecycle']);
    expect(missingRequiredSkills('product-manager', null)).toEqual(['product-lifecycle']);
  });

  it('reads the skills actually attached to a conversation', () => {
    expect(readConversationSkills({ extra: { skills: ['product-lifecycle', 'cron'] } })).toEqual([
      'product-lifecycle',
      'cron',
    ]);
    expect(readConversationSkills({ extra: {} })).toBeNull();
    expect(readConversationSkills({})).toBeNull();
    expect(readConversationSkills(null)).toBeNull();
  });

  it('uses the loaded skills without a round trip when they already satisfy the stage', async () => {
    const skills = await resolveProductRoleSkills('product-manager', ['product-lifecycle'], 'zh-CN');
    expect(skills).toEqual(['product-lifecycle']);
    expect(state.get).not.toHaveBeenCalled();
  });

  it('re-reads the role when the cached list is still empty, which is what a fast click hits', async () => {
    state.get.mockResolvedValue(stageDetail(['product-lifecycle', 'product-research']));
    const skills = await resolveProductRoleSkills('product-manager', [], 'zh-CN');
    expect(skills).toEqual(['product-lifecycle', 'product-research']);
    expect(state.get).toHaveBeenCalledWith({ id: 'product-manager', locale: 'zh-CN' });
  });

  it('refuses when the role itself has lost its skill, rather than patching the role', async () => {
    state.get.mockResolvedValue(stageDetail(['product-research']));
    await expect(resolveProductRoleSkills('product-manager', [], 'zh-CN')).resolves.toBeNull();
  });

  it('refuses when the role cannot be read at all', async () => {
    state.get.mockRejectedValue(new Error('offline'));
    await expect(resolveProductRoleSkills('product-manager', undefined, 'zh-CN')).resolves.toBeNull();
  });
});
