/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { AcpModelInfo, AcpSessionConfigOption } from '@/common/types/platform/acpTypes';
import { mapAgentAvailableCommandsToSlashCommands } from '@/common/chat/slash/guidSlashCommands';
import type { SlashCommandItem } from '@/common/chat/slash/types';
import type { AgentModeOption } from './agentTypes';
import { flattenSelectOptions } from './configSelectOptions';
import { localizeModeLabel, localizeOptionDescription, localizeThinkingLevelLabel } from './runtimeOptionLabels';

export type AgentRuntimeCatalog = {
  available_models?: unknown;
  available_modes?: unknown;
  available_commands?: unknown;
  config_options?: unknown;
  handshake?: {
    available_commands?: unknown;
  };
};

export type AgentRuntimeSelectOption = {
  value: string;
  label: string;
  description?: string;
};

export type AgentRuntimeDerivedOption = {
  id: string;
  category: string;
  currentValue?: string;
  options: AgentRuntimeSelectOption[];
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function parseJsonPayload(value: unknown): unknown {
  if (typeof value !== 'string') return value;

  try {
    return JSON.parse(value) as unknown;
  } catch {
    return value;
  }
}

function normalizeConfigOptions(value: unknown): AcpSessionConfigOption[] {
  const payload = parseJsonPayload(value);
  if (Array.isArray(payload)) {
    return payload as AcpSessionConfigOption[];
  }

  if (!isRecord(payload) || !Array.isArray(payload.config_options)) {
    return [];
  }

  return payload.config_options as AcpSessionConfigOption[];
}

function normalizeModelOption(value: unknown): { id: string; label: string; description?: string } | null {
  if (typeof value === 'string' && value.trim()) {
    return { id: value, label: value };
  }

  if (!isRecord(value)) return null;
  const id = typeof value.id === 'string' ? value.id : typeof value.value === 'string' ? value.value : '';
  if (!id) return null;
  const label = typeof value.label === 'string' ? value.label : typeof value.name === 'string' ? value.name : id;
  const description = typeof value.description === 'string' ? value.description : undefined;
  return { id, label, description };
}

function buildModelInfoFromPayload(value: unknown): AcpModelInfo | null {
  const payload = parseJsonPayload(value);
  if (!isRecord(payload) || !Array.isArray(payload.available_models)) {
    return null;
  }

  const available_models = payload.available_models.map(normalizeModelOption).filter((item) => item !== null);
  if (available_models.length === 0) return null;

  const current_model_id =
    typeof payload.current_model_id === 'string'
      ? payload.current_model_id
      : typeof payload.currentModelId === 'string'
        ? payload.currentModelId
        : (available_models[0]?.id ?? null);
  const matchedModel = available_models.find((model) => model.id === current_model_id);
  const current_model_label =
    typeof payload.current_model_label === 'string'
      ? payload.current_model_label
      : typeof payload.currentModelLabel === 'string'
        ? payload.currentModelLabel
        : (matchedModel?.label ?? current_model_id);

  return {
    current_model_id,
    current_model_label,
    available_models,
  };
}

function getConfigOptionCurrentValue(option: AcpSessionConfigOption): string | undefined {
  const optionRecord = option as AcpSessionConfigOption & { currentValue?: string };
  return option.current_value || option.selected_value || optionRecord.currentValue;
}

function buildSelectOptionFromConfigOptions(
  configOptions: AcpSessionConfigOption[],
  category: string,
  fallbackIds: string[] = []
): AgentRuntimeDerivedOption | null {
  const option =
    configOptions.find((item) => item.category === category) ||
    configOptions.find((item) => fallbackIds.includes(item.id));
  if (!option || option.type !== 'select') return null;

  // Agents may answer with grouped options (DSH reports one "DeepSeek Account"
  // container holding the real models). Flatten before mapping: a container has
  // no `value`, so treating it as a choice produces a row that cannot be sent
  // back on `session/set_config_option`.
  const options = flattenSelectOptions(option.options).map((item) => ({
    value: item.value,
    label:
      category === 'thought_level'
        ? localizeThinkingLevelLabel(item.value, item.label)
        : item.label,
    description:
      category === 'thought_level'
        ? localizeOptionDescription(item.description || undefined)
        : item.description || undefined,
  }));

  return {
    id: option.id,
    category,
    currentValue: getConfigOptionCurrentValue(option),
    options,
  };
}

function buildModelInfoFromConfigOptions(configOptions: AcpSessionConfigOption[]): AcpModelInfo | null {
  const modelOption = configOptions.find((option) => option.category === 'model' && option.type === 'select');
  if (!modelOption?.options || modelOption.options.length === 0) return null;

  // Grouped options must be flattened first (see configSelectOptions). Returning
  // null when nothing survives lets the caller fall back to the agent's own
  // `available_models` payload instead of rendering a group heading as a model.
  const flattened = flattenSelectOptions(modelOption.options);
  if (flattened.length === 0) return null;

  const available_models: AcpModelInfo['available_models'] = flattened.map((model) => ({
    id: model.value,
    label: model.label,
    description: model.description ?? undefined,
  }));

  const current_model_id = getConfigOptionCurrentValue(modelOption) || available_models[0]?.id || null;
  const matchedModel = available_models.find((model) => model.id === current_model_id);

  return {
    current_model_id,
    current_model_label: matchedModel?.label ?? current_model_id,
    available_models,
  };
}

export function buildAgentRuntimeModelInfo(agent: AgentRuntimeCatalog | null | undefined): AcpModelInfo | null {
  if (!agent) return null;

  return (
    buildModelInfoFromConfigOptions(normalizeConfigOptions(agent.config_options)) ??
    buildModelInfoFromPayload(agent.available_models)
  );
}

function normalizeModeOption(value: unknown): AgentModeOption | null {
  if (typeof value === 'string' && value.trim()) {
    return { value, label: localizeModeLabel(value, value) };
  }

  if (!isRecord(value)) return null;
  const modeValue = typeof value.id === 'string' ? value.id : typeof value.value === 'string' ? value.value : '';
  if (!modeValue) return null;

  const rawLabel = typeof value.name === 'string' ? value.name : typeof value.label === 'string' ? value.label : modeValue;
  return {
    // pi exposes reasoning effort through `available_modes` ("Thinking: off" …), so the mode
    // vocabulary needs the same treatment it gets on the config-options path.
    value: modeValue,
    label: localizeModeLabel(modeValue, rawLabel),
    description: typeof value.description === 'string' ? value.description : undefined,
  };
}

function buildModeStateFromPayload(value: unknown): { currentMode?: string; options: AgentModeOption[] } {
  const payload = parseJsonPayload(value);
  if (!isRecord(payload) || !Array.isArray(payload.available_modes)) {
    return { options: [] };
  }

  return {
    currentMode:
      typeof payload.current_mode_id === 'string'
        ? payload.current_mode_id
        : typeof payload.currentModeId === 'string'
          ? payload.currentModeId
          : undefined,
    options: payload.available_modes.map(normalizeModeOption).filter((item) => item !== null),
  };
}

function buildModeStateFromConfigOptions(configOptions: AcpSessionConfigOption[]): {
  currentMode?: string;
  options: AgentModeOption[];
} {
  const modeOption = configOptions.find((option) => option.category === 'mode' && option.type === 'select');
  if (!modeOption?.options || modeOption.options.length === 0) {
    return { options: [] };
  }

  return {
    currentMode: getConfigOptionCurrentValue(modeOption),
    options: modeOption.options.map((option) => {
      const description = (option as unknown as Record<string, unknown>).description;
      return {
        value: option.value,
        label: localizeModeLabel(option.value, option.label || option.name || option.value),
        description: typeof description === 'string' ? description : undefined,
      };
    }),
  };
}

export function buildAgentRuntimeModeState(agent: AgentRuntimeCatalog | null | undefined): {
  currentMode?: string;
  options: AgentModeOption[];
} {
  if (!agent) return { options: [] };

  const fromConfigOptions = buildModeStateFromConfigOptions(normalizeConfigOptions(agent.config_options));
  if (fromConfigOptions.options.length > 0) return fromConfigOptions;

  const fromTopLevelModes = buildModeStateFromPayload(agent.available_modes);
  if (fromTopLevelModes.options.length > 0) return fromTopLevelModes;

  return { options: [] };
}

export function buildAgentRuntimeThoughtLevelOption(
  agent: AgentRuntimeCatalog | null | undefined
): AgentRuntimeDerivedOption | null {
  if (!agent) return null;
  return buildSelectOptionFromConfigOptions(normalizeConfigOptions(agent.config_options), 'thought_level', [
    'thought_level',
    'reasoning_effort',
  ]);
}

export function buildAgentRuntimeSlashCommands(agent: AgentRuntimeCatalog | null | undefined): SlashCommandItem[] {
  if (!agent) return [];

  return mapAgentAvailableCommandsToSlashCommands(agent.available_commands ?? agent.handshake?.available_commands);
}
