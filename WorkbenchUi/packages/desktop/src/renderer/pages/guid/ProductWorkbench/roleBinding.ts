import { ipcBridge } from '@/common';
import { resolveGuidAssistantDefaults } from '../utils/assistantDefaults';

/**
 * What a product stage cannot run without.
 *
 * A stage is a fixed role, not a chat template: without its skill the agent has
 * no stage rules, no state script and no gates, so it is just a general CLI in
 * a project folder. That is why a stage conversation with no skill has to be
 * refused instead of started — the user would believe the process ran when only
 * the prompt did.
 */
export const PRODUCT_ROLE_REQUIRED_SKILLS = {
  'product-analyst': ['product-research'],
  'product-manager': ['product-lifecycle'],
  'product-developer': ['product-lifecycle'],
} as const;

export type ProductRoleId = keyof typeof PRODUCT_ROLE_REQUIRED_SKILLS;

/**
 * The selection key is not always the definition id: built-in rows can arrive
 * with a `builtin-` prefix, and comparing the raw key would quietly skip the
 * gate for exactly those rows.
 */
export const productRoleId = (id: string | null | undefined): ProductRoleId | null => {
  if (typeof id !== 'string' || !id) return null;
  const key = id.replace(/^builtin-/, '');
  return key in PRODUCT_ROLE_REQUIRED_SKILLS ? (key as ProductRoleId) : null;
};

export const isProductRole = (id: string | null | undefined): boolean => productRoleId(id) !== null;

export const requiredSkillsOf = (role: ProductRoleId): readonly string[] => PRODUCT_ROLE_REQUIRED_SKILLS[role];

/** Skills the role needs but the given list does not contain. */
export const missingRequiredSkills = (role: ProductRoleId, skills: readonly string[] | null | undefined): string[] => {
  if (!skills) return [...requiredSkillsOf(role)];
  return requiredSkillsOf(role).filter((skill) => !skills.includes(skill));
};

/**
 * Skills actually attached to a conversation, or null when the record does not
 * expose them. The backend strips nothing here, so a missing array means the
 * conversation was created without any skill override at all.
 */
export const readConversationSkills = (conversation: unknown): string[] | null => {
  if (!conversation || typeof conversation !== 'object') return null;
  const extra = (conversation as { extra?: unknown }).extra;
  if (!extra || typeof extra !== 'object') return null;
  const skills = (extra as { skills?: unknown }).skills;
  if (!Array.isArray(skills)) return null;
  return skills.filter((skill): skill is string => typeof skill === 'string');
};

/**
 * Resolve the skill list a stage conversation must be created with.
 *
 * The settings screen keeps these defaults, but they arrive asynchronously: on
 * a fast click the cached value is still empty and the old code sent `[]`,
 * which produced a bare conversation that looked like a stage. Re-read the role
 * before creating instead of trusting whatever state happens to be loaded.
 *
 * Returns null when the role's own configuration does not contain its required
 * skill — the caller must refuse and tell the user, not silently patch the role.
 */
export const resolveProductRoleSkills = async (
  role: ProductRoleId,
  current: readonly string[] | null | undefined,
  locale: string
): Promise<string[] | null> => {
  if (missingRequiredSkills(role, current).length === 0) return [...(current ?? [])];

  let detail: Awaited<ReturnType<typeof ipcBridge.assistants.get.invoke>> | null = null;
  try {
    detail = await ipcBridge.assistants.get.invoke({ id: role, locale });
  } catch {
    return null;
  }
  const configured = resolveGuidAssistantDefaults(detail).skillIds;
  if (missingRequiredSkills(role, configured).length > 0) return null;
  return configured;
};
