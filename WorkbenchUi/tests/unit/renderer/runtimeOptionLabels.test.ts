/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { describe, expect, it, beforeEach } from 'vitest';

import {
  localizeModeLabel,
  localizeOptionDescription,
  localizeThinkingLevelLabel,
  setOptionLabelLanguage,
  translateThinkingLevel,
} from '@/renderer/utils/model/runtimeOptionLabels';

// The helpers translate only when the UI language is Chinese; the i18n service normally
// pushes the language in. Tests drive it directly.
beforeEach(() => {
  setOptionLabelLanguage('zh-CN');
});

describe('translateThinkingLevel', () => {
  it('maps bare values', () => {
    expect(translateThinkingLevel('off')).toBe('关闭');
    expect(translateThinkingLevel('minimal')).toBe('极简');
    expect(translateThinkingLevel('medium')).toBe('中');
    expect(translateThinkingLevel('max')).toBe('最高');
  });

  it('recovers the level from a prefixed label', () => {
    expect(translateThinkingLevel('high', 'Thinking: high')).toBe('高');
    expect(translateThinkingLevel('low', 'Reasoning effort: low')).toBe('低');
  });

  it('returns undefined for vocabulary it does not own', () => {
    expect(translateThinkingLevel('plan', 'Plan')).toBeUndefined();
    // Same text before and after stripping: not a prefixed level label.
    expect(translateThinkingLevel('weird', 'weird')).toBeUndefined();
  });
});

describe('localizeThinkingLevelLabel', () => {
  it('drops the agent-authored prefix when the UI is Chinese', () => {
    expect(localizeThinkingLevelLabel('high', 'Thinking: high')).toBe('高');
    expect(localizeThinkingLevelLabel('max', 'Max')).toBe('最高');
  });

  it('keeps unknown values verbatim', () => {
    expect(localizeThinkingLevelLabel('turbo', 'Turbo')).toBe('Turbo');
  });

  it('is a no-op outside Chinese', () => {
    setOptionLabelLanguage('en-US');
    expect(localizeThinkingLevelLabel('high', 'Thinking: high')).toBe('Thinking: high');
    expect(localizeModeLabel('off', 'Thinking: off')).toBe('Thinking: off');
    expect(localizeOptionDescription('The default balance for most tasks.')).toBe(
      'The default balance for most tasks.'
    );
  });
});

describe('localizeModeLabel', () => {
  it('keeps the thinking prefix so a level is not mistaken for a permission', () => {
    expect(localizeModeLabel('off', 'Thinking: off')).toBe('思考：关闭');
    expect(localizeModeLabel('medium', 'Thinking: medium')).toBe('思考：中');
  });

  it('leaves real permission vocabulary to the caller', () => {
    expect(localizeModeLabel('plan', 'Plan')).toBe('Plan');
    expect(localizeModeLabel('full-access', 'Full access')).toBe('Full access');
  });
});

describe('localizeOptionDescription', () => {
  it('translates known reasoning-effort help text only', () => {
    expect(localizeOptionDescription('Reserve for the hardest quality-first tasks.')).toBe(
      '留给最看重质量的高难度任务。'
    );
    expect(localizeOptionDescription('Something else entirely.')).toBe('Something else entirely.');
    expect(localizeOptionDescription(null)).toBeUndefined();
  });
});
