/**
 * Question presets for the research form.
 *
 * The question field is required and becomes the agent's study brief, so a
 * blank box produces a vague report but still passes validation. Presets give
 * the user a starting sentence instead of a blank rectangle.
 *
 * Kept as a pure function because the rule has one non-obvious edge: a preset
 * may be a substring of another one, and clicking twice has to undo rather than
 * append a duplicate.
 */

/** Append a preset on its own line, or remove it if it is already there. */
export function toggleQuestionPreset(current: string, preset: string): string {
  const text = preset.trim();
  if (!text) return current;

  const lines = current.split('\n');
  const kept = lines.filter((line) => line.trim() !== text);
  if (kept.length !== lines.length) {
    return kept.join('\n').trim();
  }

  const base = current.trim();
  return base ? `${base}\n${text}` : text;
}

/** True when the preset is already part of the brief. */
export function hasQuestionPreset(current: string, preset: string): boolean {
  const text = preset.trim();
  if (!text) return false;
  return current.split('\n').some((line) => line.trim() === text);
}
