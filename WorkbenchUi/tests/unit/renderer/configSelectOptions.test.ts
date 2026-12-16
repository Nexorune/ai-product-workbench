import { describe, expect, it } from 'vitest';
import { buildAgentRuntimeModelInfo } from '@/renderer/utils/model/agentRuntimeCatalog';
import { flattenSelectOptions } from '@/renderer/utils/model/configSelectOptions';

/**
 * The wire format dsh actually sends. Its `model` option is a single group whose
 * children are the real models — reading only the first level yields one bogus
 * row named "DeepSeek Account" and loses both models.
 */
const FLASH = '["deepseek-account","deepseek-flash"]';
const PRO = '["deepseek-account","deepseek-v4-pro"]';

const dshAgent = {
  config_options: {
    config_options: [
      {
        id: 'model',
        name: 'Model',
        category: 'model',
        type: 'select',
        currentValue: PRO,
        options: [
          {
            group: 'deepseek-account',
            name: 'DeepSeek Account',
            options: [
              { value: FLASH, name: 'DeepSeek-V4.1-Flash' },
              {
                value: PRO,
                name: 'DeepSeek-V4-Pro',
                description: 'Stronger agentic coding, knowledge, and difficult reasoning.',
              },
            ],
          },
        ],
      },
      {
        id: 'reasoning_effort',
        name: 'Reasoning effort',
        category: 'thought_level',
        type: 'select',
        currentValue: 'high',
        options: [
          { value: 'low', name: 'Low' },
          { value: 'high', name: 'High' },
        ],
      },
    ],
  },
  available_models: {
    current_model_id: PRO,
    current_model_label: 'DeepSeek-V4-Pro',
    available_models: [
      { id: FLASH, label: 'DeepSeek-V4.1-Flash' },
      { id: PRO, label: 'DeepSeek-V4-Pro' },
    ],
  },
};

describe('flattenSelectOptions', () => {
  it('leaves a flat option list untouched', () => {
    expect(
      flattenSelectOptions([
        { value: 'a', name: 'A' },
        { value: 'b', label: 'B', description: 'second' },
      ])
    ).toEqual([
      { value: 'a', label: 'A', description: undefined },
      { value: 'b', label: 'B', description: 'second' },
    ]);
  });

  it('descends into grouped entries and drops the group heading', () => {
    const options = flattenSelectOptions(dshAgent.config_options.config_options[0].options);
    expect(options.map((option) => option.value)).toEqual([FLASH, PRO]);
    expect(options.map((option) => option.label)).toEqual(['DeepSeek-V4.1-Flash', 'DeepSeek-V4-Pro']);
    expect(options.some((option) => option.label === 'DeepSeek Account')).toBe(false);
  });

  it('drops entries without a usable value (an unselectable row is worse than none)', () => {
    expect(
      flattenSelectOptions([
        { name: '无值的空壳' },
        { value: '   ', name: '空白值' },
        { value: 'ok', name: 'OK' },
      ])
    ).toEqual([{ value: 'ok', label: 'OK', description: undefined }]);
  });

  it('keeps one row per value when the same model appears under two groups', () => {
    const options = flattenSelectOptions([
      { group: 'g1', options: [{ value: 'v', name: 'V' }] },
      { group: 'g2', options: [{ value: 'v', name: 'V' }] },
    ]);
    expect(options).toHaveLength(1);
  });

  it('handles groups nested more than one level', () => {
    const options = flattenSelectOptions([{ group: 'outer', options: [{ group: 'inner', options: [{ value: 'v', name: 'V' }] }] }]);
    expect(options).toEqual([{ value: 'v', label: 'V', description: undefined }]);
  });

  it('returns an empty list for an empty or missing input', () => {
    expect(flattenSelectOptions([])).toEqual([]);
    expect(flattenSelectOptions(undefined)).toEqual([]);
    expect(flattenSelectOptions(null)).toEqual([]);
  });
});

describe('buildAgentRuntimeModelInfo with a grouped model option', () => {
  it('lists both real dsh models instead of the group heading', () => {
    const info = buildAgentRuntimeModelInfo(dshAgent);
    expect(info).not.toBeNull();
    expect(info?.available_models.map((model) => model.id)).toEqual([FLASH, PRO]);
    expect(info?.available_models.map((model) => model.label)).toEqual(['DeepSeek-V4.1-Flash', 'DeepSeek-V4-Pro']);
  });

  it('matches the current model so the picker shows its label, not the raw value', () => {
    const info = buildAgentRuntimeModelInfo(dshAgent);
    expect(info?.current_model_id).toBe(PRO);
    expect(info?.current_model_label).toBe('DeepSeek-V4-Pro');
  });

  it('falls back to the agent payload when the option list carries no real value', () => {
    const info = buildAgentRuntimeModelInfo({
      config_options: {
        config_options: [
          { id: 'model', category: 'model', type: 'select', options: [{ group: 'g', name: 'Only a heading' }] },
        ],
      },
      available_models: dshAgent.available_models,
    });
    expect(info?.available_models.map((model) => model.id)).toEqual([FLASH, PRO]);
  });

  it('still works for a flat option list', () => {
    const info = buildAgentRuntimeModelInfo({
      config_options: {
        config_options: [
          {
            id: 'model',
            category: 'model',
            type: 'select',
            current_value: 'b',
            options: [
              { value: 'a', name: 'A' },
              { value: 'b', name: 'B' },
            ],
          },
        ],
      },
    });
    expect(info?.current_model_id).toBe('b');
    expect(info?.current_model_label).toBe('B');
  });
});
