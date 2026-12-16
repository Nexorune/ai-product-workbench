/**
 * Where a new project folder goes.
 *
 * "Choose a folder" has two honest readings and the product cannot guess which
 * one the user meant: the folder they picked may be the container for a new
 * project folder, or it may already *be* the project folder they just made in
 * the picker. Offering only the first reading produced nested `写作/写作`
 * directories, and nothing on screen said it was about to happen.
 *
 * So the mode is an explicit choice, the resulting path is always shown before
 * the user commits, and the rules below mirror the backend exactly
 * (`WorkbenchCore/crates/workbench-file/src/product/service.rs` `create`) so a
 * predictable rejection never reaches the server as a generic failure.
 */
export type ProjectLocationMode = 'in-place' | 'sub-folder';

/** Byte length, because the backend bounds names in bytes, not characters. */
const byteLength = (value: string): number => new TextEncoder().encode(value).length;

const MAX_NAME_BYTES = 120;

/**
 * Windows paths carry no forward slash; everything else is POSIX. Guessing from
 * the string is enough here because the path always comes back from the OS
 * picker, never from free text.
 */
const separatorOf = (path: string): string => (path.includes('\\') && !path.includes('/') ? '\\' : '/');

/** Trailing separators are noise in a preview and break a basename compare. */
const trimTrailingSeparators = (path: string): string => path.replace(/[\\/]+$/, '');

/** The last segment of a path — the name the user sees in Finder/Explorer. */
export const folderName = (path: string): string => {
  const trimmed = trimTrailingSeparators(path);
  // A bare root ("/" or "C:\") has no segment to show; fall back to the path.
  return trimmed.split(/[\\/]/).pop() || trimmed || path;
};

export const joinPath = (parent: string, child: string): string =>
  `${trimTrailingSeparators(parent)}${separatorOf(parent)}${child}`;

/** The directory the project will actually live in, for the preview line. */
export const projectPath = (parent: string, name: string, mode: ProjectLocationMode): string => {
  if (!parent) return '';
  if (mode === 'in-place') return trimTrailingSeparators(parent);
  const trimmed = name.trim();
  return trimmed ? joinPath(parent, trimmed) : trimTrailingSeparators(parent);
};

/**
 * The exact mistake this screen exists to prevent: the chosen folder is already
 * named after the project, so a sub-folder would repeat the name one level
 * deeper. Not an error — some people really do want `写作/写作` — but it has to
 * be said out loud before the folder is created.
 */
export const wouldNestSameName = (parent: string, name: string, mode: ProjectLocationMode): boolean =>
  mode === 'sub-folder' && Boolean(parent) && folderName(parent) === name.trim() && name.trim().length > 0;

/**
 * Mirrors the backend's validation so the modal can disable the button and say
 * which rule was broken, instead of letting the user click into a generic
 * "creation failed". Returns an i18n key, or null when the name is accepted.
 */
export const projectNameError = (name: string, mode: ProjectLocationMode): string | null => {
  const trimmed = name.trim();
  if (!trimmed) return 'guid.product.nameRequired';
  if (byteLength(trimmed) > MAX_NAME_BYTES) return 'guid.product.nameTooLong';
  if (trimmed.includes('\0')) return 'guid.product.nameInvalid';
  // In place the name is only a title, so the path-segment rules do not apply.
  if (mode === 'in-place') return null;
  if (trimmed === '.' || trimmed === '..') return 'guid.product.nameInvalid';
  if (/[/\\]/.test(trimmed)) return 'guid.product.nameNoSeparator';
  if (trimmed.startsWith('.')) return 'guid.product.nameNoLeadingDot';
  return null;
};

/**
 * Seed a folder name from the home-page brief. Strips what the backend would
 * reject rather than handing the user a name that cannot be created — a brief
 * starting with ".env" used to fill in ".env …" and then fail on submit.
 */
export const suggestProjectName = (intent: string): string =>
  intent
    .trim()
    .replace(/[/\\]/g, '')
    .replace(/\s+/g, ' ')
    .replace(/^\.+/, '')
    .slice(0, 24)
    .trim();
