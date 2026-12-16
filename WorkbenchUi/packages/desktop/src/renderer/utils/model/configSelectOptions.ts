/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Flatten ACP select options.
 *
 * ACP lets an agent answer a `select` config option with *grouped* entries: a
 * container `{ group, name, options: [...] }` instead of the flat leaf
 * `{ value, name }`. DSH (DeepSeek Harness) does exactly that — it reports one
 * "DeepSeek Account" group whose children are the real models.
 *
 * Every consumer here wants "one row per selectable value", so containers have
 * to be walked and never rendered. Reading only the first level turns the group
 * heading into a fake entry: its `value` is undefined (nothing can be sent back
 * on `session/set_config_option`) and the real models vanish. That is how DSH
 * ended up with a single unselectable "DeepSeek Account" row and no way to
 * switch models.
 */

export type RawSelectOptionLike = {
  value?: unknown;
  name?: string | null;
  label?: string | null;
  description?: string | null;
  group?: string | null;
  options?: readonly RawSelectOptionLike[] | null;
};

export type FlattenedSelectOption = {
  value: string;
  label: string;
  description?: string | null;
};

/**
 * Walk `options` depth-first and return only real leaves, in wire order.
 *
 * - A container contributes nothing itself, only its children.
 * - Entries without a usable string `value` are dropped: an option the user
 *   cannot commit is worse than no option.
 * - Duplicates (the same value offered under two groups) collapse to the first.
 */
export function flattenSelectOptions(
  options: readonly RawSelectOptionLike[] | null | undefined
): FlattenedSelectOption[] {
  const flattened: FlattenedSelectOption[] = [];
  const seen = new Set<string>();

  const walk = (nodes: readonly RawSelectOptionLike[] | null | undefined): void => {
    if (!nodes) return;
    for (const node of nodes) {
      if (!node || typeof node !== 'object') continue;

      if (typeof node.value === 'string' && node.value.trim() && !seen.has(node.value)) {
        seen.add(node.value);
        flattened.push({
          value: node.value,
          label: node.label || node.name || node.value,
          description: node.description ?? undefined,
        });
      }

      // Grouped entries carry their real options one level down.
      if (Array.isArray(node.options)) walk(node.options);
    }
  };

  walk(options);
  return flattened;
}
