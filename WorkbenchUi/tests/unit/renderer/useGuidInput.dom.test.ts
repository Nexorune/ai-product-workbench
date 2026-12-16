/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Regression test for ELECTRON-1K6: pasting/dropping files into the Guid input
 * must not clear the user-selected workspace dir. Drag and paste both flow
 * through `handleFilesPasted` (see `useDragUpload({ onFilesAdded: handleFilesPasted })`).
 */

import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { useGuidInput } from '@/renderer/pages/guid/hooks/useGuidInput';

vi.mock('@/renderer/hooks/file/useDragUpload', () => ({
  useDragUpload: () => ({ isFileDragging: false, dragHandlers: {} }),
}));

vi.mock('@/renderer/hooks/file/usePasteService', () => ({
  usePasteService: () => ({ onPaste: vi.fn(), onFocus: vi.fn() }),
}));

beforeEach(() => sessionStorage.clear());

describe('useGuidInput — ELECTRON-1K6', () => {
  it('handleFilesPasted preserves the selected workspace dir', () => {
    const { result } = renderHook(() => useGuidInput({ locationState: null }));

    act(() => {
      result.current.setDir('/Users/me/projects/my-project');
    });
    expect(result.current.dir).toBe('/Users/me/projects/my-project');

    act(() => {
      result.current.handleFilesPasted([
        // FileMetadata only needs `path` for this hook's purposes.
        { path: '/tmp/a.png' } as never,
        { path: '/tmp/b.txt' } as never,
      ]);
    });

    // Paste/drag bytes are uploaded to the managed dir → `upload` refs.
    expect(result.current.files).toEqual([
      { kind: 'upload', path: '/tmp/a.png' },
      { kind: 'upload', path: '/tmp/b.txt' },
    ]);
    expect(result.current.dir).toBe('/Users/me/projects/my-project');
  });

  it('handleFilesUploaded also preserves the selected workspace dir', () => {
    const { result } = renderHook(() => useGuidInput({ locationState: null }));

    act(() => {
      result.current.setDir('/Users/me/projects/my-project');
      result.current.handleFilesUploaded(['/tmp/c.pdf']);
    });

    expect(result.current.files).toEqual([{ kind: 'upload', path: '/tmp/c.pdf' }]);
    expect(result.current.dir).toBe('/Users/me/projects/my-project');
  });
});

describe('useGuidInput — source-tagged file kinds', () => {
  // Tripwire: the Guid "Add files" entry (backend-machine picker) must produce
  // `local` refs, while device uploads/paste produce `upload`. If handleFilesPicked
  // is ever wired to uploadFileRef, this flips to `upload` and fails.
  it('handleFilesPicked tags backend-machine picks as local refs', () => {
    const { result } = renderHook(() => useGuidInput({ locationState: null }));

    act(() => {
      result.current.handleFilesPicked(['/backend/abs/a.ts', '/backend/abs/b.ts']);
    });

    expect(result.current.files).toEqual([
      { kind: 'local', path: '/backend/abs/a.ts' },
      { kind: 'local', path: '/backend/abs/b.ts' },
    ]);
  });

  it('keeps local (picked) and upload (device) kinds distinct in one list', () => {
    const { result } = renderHook(() => useGuidInput({ locationState: null }));

    act(() => {
      result.current.handleFilesPicked(['/backend/local.ts']);
      result.current.handleFilesUploaded(['/tmp/upload.png']);
    });

    expect(result.current.files).toEqual([
      { kind: 'local', path: '/backend/local.ts' },
      { kind: 'upload', path: '/tmp/upload.png' },
    ]);
  });

  it('handleRemoveFile removes by the ref path regardless of kind', () => {
    const { result } = renderHook(() => useGuidInput({ locationState: null }));

    act(() => {
      result.current.handleFilesPicked(['/backend/local.ts']);
      result.current.handleFilesUploaded(['/tmp/upload.png']);
    });
    act(() => {
      result.current.handleRemoveFile('/backend/local.ts');
    });

    expect(result.current.files).toEqual([{ kind: 'upload', path: '/tmp/upload.png' }]);
  });
});

describe('product setup navigation draft', () => {
  it('preserves the idea and project when returning from model settings', () => {
    const first = renderHook(() => useGuidInput({ locationState: null }));
    act(() => {
      first.result.current.setInput('Build a research tool');
      first.result.current.setDir('/project');
    });
    first.unmount();
    const second = renderHook(() => useGuidInput({ locationState: null }));
    expect(second.result.current.input).toBe('Build a research tool');
    expect(second.result.current.dir).toBe('/project');
  });
  it('restores mixed attachment references with the draft after settings or refresh', () => {
    const first = renderHook(() => useGuidInput({ locationState: null }));
    const files = [
      { kind: 'local' as const, path: '/project/brief.pdf' },
      { kind: 'upload' as const, path: '/tmp/research.png' },
      { kind: 'project' as const, pe_id: 'entry-1', relative_path: 'notes.md' },
    ];
    act(() => {
      first.result.current.setInput('Use these references');
      first.result.current.setDir('/project');
      first.result.current.setFiles(files);
    });
    first.unmount();
    const second = renderHook(() => useGuidInput({ locationState: null }));
    expect(second.result.current.files).toEqual(files);
    act(() => second.result.current.handleRemoveFile('/tmp/research.png'));
    second.unmount();
    const third = renderHook(() => useGuidInput({ locationState: null }));
    expect(third.result.current.files).toEqual([files[0], files[2]]);
    expect(third.result.current.input).toBe('Use these references');
  });
  it('ignores malformed saved attachments while retaining valid references', () => {
    const valid = { kind: 'local', path: '/project/brief.pdf' };
    sessionStorage.setItem(
      'product-home-draft',
      JSON.stringify({ input: 'Keep the brief', files: [valid, null, '/legacy.pdf', { kind: 'upload', path: 1 }] })
    );
    const { result } = renderHook(() => useGuidInput({ locationState: null }));
    expect(result.current.files).toEqual([valid]);
  });
  it('ignores corrupt browser storage', () => {
    sessionStorage.setItem('product-home-draft', 'invalid json');
    const { result } = renderHook(() => useGuidInput({ locationState: null }));
    expect(result.current.input).toBe('');
  });
});

describe('research draft intent persistence', () => {
  const intent = { role: 'product-manager' as const, workspace: '/research-project', priorIds: ['user-mcp'] };
  it('restores the explicit research intent together with its unsent draft after remount', () => {
    const first = renderHook(() => useGuidInput({ locationState: null }));
    act(() => {
      first.result.current.setDir(intent.workspace);
      first.result.current.setInput('Human-selected research findings');
      first.result.current.setResearchIntent(intent);
    });
    first.unmount();
    const second = renderHook(() => useGuidInput({ locationState: null }));
    expect(second.result.current.researchIntent).toEqual(intent);
    expect(second.result.current.input).toBe('Human-selected research findings');
    expect(second.result.current.dir).toBe(intent.workspace);
  });
  it('drops research intent when the project changes', () => {
    sessionStorage.setItem(
      'product-home-draft',
      JSON.stringify({ input: 'Research', dir: intent.workspace, researchIntent: intent })
    );
    const { result } = renderHook(() => useGuidInput({ locationState: null }));
    act(() => result.current.setDir('/another-project'));
    expect(result.current.researchIntent).toBeNull();
    expect(JSON.parse(sessionStorage.getItem('product-home-draft') || '{}').researchIntent).toBeUndefined();
  });
  it('drops research intent when the draft is cleared or sent', () => {
    sessionStorage.setItem(
      'product-home-draft',
      JSON.stringify({ input: 'Research', dir: intent.workspace, researchIntent: intent })
    );
    const { result } = renderHook(() => useGuidInput({ locationState: null }));
    act(() => result.current.setInput(''));
    expect(result.current.researchIntent).toBeNull();
    expect(JSON.parse(sessionStorage.getItem('product-home-draft') || '{}').researchIntent).toBeUndefined();
  });
  it('does not infer research intent from arbitrary draft text', () => {
    sessionStorage.setItem(
      'product-home-draft',
      JSON.stringify({ input: 'Use chaichai product-research', dir: intent.workspace })
    );
    const { result } = renderHook(() => useGuidInput({ locationState: null }));
    expect(result.current.researchIntent).toBeNull();
  });
  it('rejects malformed stored research intent', () => {
    sessionStorage.setItem(
      'product-home-draft',
      JSON.stringify({
        input: 'Research',
        dir: intent.workspace,
        researchIntent: { ...intent, role: 'product-developer' },
      })
    );
    const { result } = renderHook(() => useGuidInput({ locationState: null }));
    expect(result.current.researchIntent).toBeNull();
  });
});
