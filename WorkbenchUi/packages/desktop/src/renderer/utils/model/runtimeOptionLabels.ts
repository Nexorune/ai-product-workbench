/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Display-side localisation for values that the ACP agent names itself.
 *
 * `thought_level` / `reasoning_effort` labels arrive from the agent process, not from our
 * locale files: pi sends `Thinking: high`, dsh sends `High` under the very same category.
 * They cannot be translated with `t()`, and rewriting the agent's data would defeat the
 * point of a protocol option list (the value is what gets sent back on
 * `session/set_config_option`). So we translate at the last moment — in the renderer,
 * keyed by the option VALUE — and leave the wire format untouched.
 *
 * Only the reasoning-effort vocabulary is covered. Technical identifiers (agent ids, bot
 * tokens, app ids, model ids, provider ids) are deliberately left verbatim: they are names,
 * not prose, and a translated name would no longer match what the user sees elsewhere.
 */

/** Reasoning-effort vocabulary → Simplified Chinese. Keys are lower-cased values or label tails. */
const THINKING_LEVEL_LABELS: Record<string, string> = {
  off: '关闭',
  none: '关闭',
  disabled: '关闭',
  minimal: '极简',
  low: '低',
  medium: '中',
  mid: '中',
  high: '高',
  max: '最高',
  xhigh: '超高',
  'extra-high': '超高',
  ultra: '超高',
};

/** Known English help texts that ship with the reasoning-effort options. */
const THINKING_LEVEL_DESCRIPTIONS: Record<string, string> = {
  'use for simple tasks that do not need reasoning.': '用于不需要推理的简单任务。',
  'prefer for routine or latency-sensitive tasks.': '适合常规任务或对延迟敏感的任务。',
  'the default balance for most tasks.': '多数任务下的默认平衡档。',
  'reserve for the hardest quality-first tasks.': '留给最看重质量的高难度任务。',
};

/** `Thinking: off` / `Reasoning effort: high` / `思考：高` → the level is inside the label. */
const THINKING_LABEL_PREFIX = /^(thinking|reasoning(\s*effort)?|思考(强度)?)\s*[:：]\s*/i;

const normalize = (value?: string | null): string => (value ?? '').trim().toLowerCase();

/**
 * Active UI language, pushed in by the i18n service.
 *
 * Read through a plain module variable rather than `i18n.language`: importing the i18n
 * singleton here would drag `initReactI18next` (and the whole locale graph) into every
 * consumer of this module, including tests that mock `react-i18next` partially.
 */
let uiLanguage = '';

export function setOptionLabelLanguage(language?: string | null): void {
  uiLanguage = language ?? '';
}

const isChineseUi = (): boolean => uiLanguage.toLowerCase().startsWith('zh');

/** `off` / `Thinking: off` → `关闭`. Returns undefined when the value is not a level. */
export function translateThinkingLevel(
  value?: string | null,
  label?: string | null
): string | undefined {
  const direct = THINKING_LEVEL_LABELS[normalize(value)];
  if (direct) return direct;
  const stripped = (label ?? '').replace(THINKING_LABEL_PREFIX, '');
  if (!stripped || stripped === label) return undefined;
  return THINKING_LEVEL_LABELS[normalize(stripped)];
}

/**
 * Label for an option under `thought_level` / `reasoning_effort`.
 * The surrounding menu is already titled 思考强度, so the bare level name is enough.
 */
export function localizeThinkingLevelLabel(value?: string | null, label?: string | null): string {
  const raw = label ?? value ?? '';
  if (!isChineseUi()) return raw;
  return translateThinkingLevel(value, label) ?? raw;
}

/**
 * Label for an option under `mode`.
 *
 * Some agents fold reasoning effort into the mode slot (pi names its choices
 * `Thinking: off`…). Those still read as permission values in our UI, so the prefix is
 * kept and translated — 「思考：高」 — instead of a bare 高 under a 授权模式 heading.
 */
export function localizeModeLabel(value?: string | null, label?: string | null): string {
  const raw = label ?? value ?? '';
  if (!isChineseUi()) return raw;
  const hasThinkingPrefix = THINKING_LABEL_PREFIX.test(raw) || THINKING_LABEL_PREFIX.test(value ?? '');
  if (!hasThinkingPrefix) return raw;
  const level = translateThinkingLevel(value, raw);
  return level ? `思考：${level}` : raw;
}

/** Tooltip text for a reasoning-effort option, translated only when we recognise it. */
export function localizeOptionDescription(description?: string | null): string | undefined {
  if (!description) return undefined;
  if (!isChineseUi()) return description;
  return THINKING_LEVEL_DESCRIPTIONS[normalize(description)] ?? description;
}
