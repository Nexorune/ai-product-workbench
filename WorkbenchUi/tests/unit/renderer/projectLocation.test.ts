/**
 * The folder a new project lands in.
 *
 * Regression context: picking `…/ChatGPT/写作` for a project named 写作 created
 * `…/ChatGPT/写作/写作`, because "choose a folder" only ever meant "choose the
 * parent" and the dialog never showed the resulting path. These tests pin the
 * two readings apart and pin the rules to the backend's
 * (`WorkbenchCore/crates/workbench-file/src/product/service.rs` `create`).
 */
import { describe, expect, it } from 'vitest';
import {
  folderName,
  joinPath,
  projectNameError,
  projectPath,
  suggestProjectName,
  wouldNestSameName,
} from '@/renderer/pages/guid/ProductWorkbench/projectLocation';

describe('folderName', () => {
  it('reads the last segment on both separator styles', () => {
    expect(folderName('/Users/me/ChatGPT/写作')).toBe('写作');
    expect(folderName('C:\\Users\\me\\ChatGPT\\写作')).toBe('写作');
  });
  it('ignores trailing separators, which the picker sometimes returns', () => {
    expect(folderName('/Users/me/写作/')).toBe('写作');
  });
  it('falls back to the path itself at a filesystem root', () => {
    expect(folderName('/')).toBe('/');
  });
});

describe('joinPath', () => {
  it('keeps the platform separator rather than normalizing to POSIX', () => {
    expect(joinPath('C:\\Users\\me', '写作')).toBe('C:\\Users\\me\\写作');
    expect(joinPath('/Users/me', '写作')).toBe('/Users/me/写作');
  });
  it('does not double the separator', () => {
    expect(joinPath('/Users/me/', '写作')).toBe('/Users/me/写作');
  });
});

describe('projectPath', () => {
  it('is the chosen folder itself in place', () => {
    expect(projectPath('/Users/me/ChatGPT/写作', '写作', 'in-place')).toBe('/Users/me/ChatGPT/写作');
  });
  it('appends the project name in sub-folder mode', () => {
    expect(projectPath('/Users/me/ChatGPT', '写作', 'sub-folder')).toBe('/Users/me/ChatGPT/写作');
  });
  it('shows the parent alone while the name is still empty', () => {
    expect(projectPath('/Users/me/ChatGPT', '  ', 'sub-folder')).toBe('/Users/me/ChatGPT');
  });
  it('is empty with no folder chosen, so the preview line stays hidden', () => {
    expect(projectPath('', '写作', 'sub-folder')).toBe('');
  });
});

describe('wouldNestSameName', () => {
  it('flags the exact case that produced 写作/写作', () => {
    expect(wouldNestSameName('/Users/me/ChatGPT/写作', '写作', 'sub-folder')).toBe(true);
  });
  it('stays quiet once the user switches to in place', () => {
    expect(wouldNestSameName('/Users/me/ChatGPT/写作', '写作', 'in-place')).toBe(false);
  });
  it('stays quiet when the names differ', () => {
    expect(wouldNestSameName('/Users/me/ChatGPT/写作', '1', 'sub-folder')).toBe(false);
  });
});

describe('projectNameError', () => {
  it('accepts an ordinary name in both modes', () => {
    expect(projectNameError('写作', 'sub-folder')).toBeNull();
    expect(projectNameError('写作', 'in-place')).toBeNull();
  });
  it('requires a non-blank name', () => {
    expect(projectNameError('   ', 'in-place')).toBe('guid.product.nameRequired');
  });
  it('rejects path segments the backend would reject, but only in sub-folder mode', () => {
    expect(projectNameError('a/b', 'sub-folder')).toBe('guid.product.nameNoSeparator');
    expect(projectNameError('a\\b', 'sub-folder')).toBe('guid.product.nameNoSeparator');
    expect(projectNameError('.env 配置', 'sub-folder')).toBe('guid.product.nameNoLeadingDot');
    expect(projectNameError('..', 'sub-folder')).toBe('guid.product.nameInvalid');
    // In place the name is a title, never a path segment.
    expect(projectNameError('a/b', 'in-place')).toBeNull();
    expect(projectNameError('.env 配置', 'in-place')).toBeNull();
  });
  it('bounds the name in bytes, matching the backend', () => {
    // 40 CJK characters is 120 UTF-8 bytes — the limit; 41 is over it, even
    // though a character count would still read as short.
    expect(projectNameError('写'.repeat(40), 'in-place')).toBeNull();
    expect(projectNameError('写'.repeat(41), 'in-place')).toBe('guid.product.nameTooLong');
  });
});

describe('suggestProjectName', () => {
  it('strips what the backend would reject instead of pre-filling a doomed name', () => {
    expect(suggestProjectName('.env 配置管理工具')).toBe('env 配置管理工具');
    expect(suggestProjectName('做一个 a/b 工具')).toBe('做一个 ab 工具');
  });
  it('collapses whitespace and clips to a usable folder name', () => {
    expect(suggestProjectName('  写作\n 助手  ')).toBe('写作 助手');
    expect(suggestProjectName('写'.repeat(40))).toBe('写'.repeat(24));
  });
});
