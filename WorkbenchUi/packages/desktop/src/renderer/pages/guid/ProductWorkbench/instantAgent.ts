import type { Assistant } from '@/common/types/agent/assistantTypes';

/** The three ordered product stages; anything else is a free-form agent. */
export const PRODUCT_ROLE_IDS = new Set(['product-analyst', 'product-manager', 'product-developer']);

/**
 * 「即时任务」 must land on an agent that can answer without extra setup.
 *
 * `aionrs` is the built-in runtime: it has no authentication of its own, so it
 * reports `online` even when no model provider exists, and picking it drops the
 * user on a "configure a model" banner instead of a chat. External ACP agents
 * (Codex, Cursor, Pi) bring their own login and model list through the ACP
 * handshake, so they are the only ones this entry may select.
 *
 * A custom ACP agent carries no `acp_backend`: its identity is the launch
 * command in `agent_metadata`, not a builtin slug. Requiring a backend here
 * used to hide script-based harnesses that run perfectly well, so the check is
 * on `type` alone.
 */
export function isInstantReady(assistant: Assistant): boolean {
  if (assistant.enabled === false) return false;
  if (assistant.agent_status !== 'online') return false;
  if (PRODUCT_ROLE_IDS.has(assistant.id)) return false;
  return assistant.agent?.type === 'acp';
}

export function pickInstantAgent(assistants: readonly Assistant[]): Assistant | undefined {
  return assistants.find(isInstantReady);
}
