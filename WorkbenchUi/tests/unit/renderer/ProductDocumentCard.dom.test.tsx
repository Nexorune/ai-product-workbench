import { fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import DocumentCard, { documentLooksLong } from '@/renderer/pages/guid/ProductWorkbench/DocumentCard';

vi.mock('@/renderer/components/Markdown', () => ({
  default: ({ children }: { children: string }) => <div data-testid='markdown-view'>{children}</div>,
}));

const markdown = '# 产品需求文档\n\n**目标用户**：普通消费者。';
// Long enough that both the heuristic and a real 360px window have to fold it.
const longDoc =
  '# 产品需求文档\n\n' +
  Array.from({ length: 30 }, (_, index) =>
    `段落 ${index + 1}：这是一段用于验证折叠行为的产品需求说明，包含目标、范围与验收依据。`.repeat(3)
  ).join('\n\n');

describe('DocumentCard', () => {
  it('reads a markdown document as rendered content, not source', () => {
    render(<DocumentCard label='产品需求文档' path='product/PRD.md' content={markdown} />);
    expect(screen.getByTestId('markdown-view')).toHaveTextContent('产品需求文档');
    expect(document.querySelector('pre')).toBeNull();
  });

  it('opens in preview and makes the two views an explicit switch', () => {
    render(<DocumentCard label='产品需求文档' path='product/PRD.md' content={markdown} />);
    // The default view is the readable preview, and the control says so.
    expect(screen.getByTestId('product-document-preview-mode')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('product-document-source-mode')).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByTestId('markdown-view')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('product-document-source-mode'));
    expect(screen.queryByTestId('markdown-view')).toBeNull();
    expect(document.querySelector('pre')?.textContent).toBe(markdown);
    expect(screen.getByTestId('product-document-source-mode')).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(screen.getByTestId('product-document-preview-mode'));
    expect(screen.getByTestId('markdown-view')).toBeInTheDocument();
    expect(screen.getByTestId('product-document-preview-mode')).toHaveAttribute('aria-pressed', 'true');
  });

  it('leaves non-markdown artifacts in their code view', () => {
    render(<DocumentCard label='接口定义' path='product/api.json' content='{"a":1}' />);
    expect(screen.queryByTestId('product-document-preview-mode')).toBeNull();
    expect(screen.queryByTestId('product-document-source-mode')).toBeNull();
    expect(document.querySelector('pre')?.textContent).toBe('{"a":1}');
  });

  it('does not offer a mode switch when the path is unknown', () => {
    render(<DocumentCard label='说明' content='纯文本' />);
    expect(screen.queryByTestId('product-document-preview-mode')).toBeNull();
    expect(screen.queryByTestId('product-document-source-mode')).toBeNull();
    expect(document.querySelector('pre')?.textContent).toBe('纯文本');
  });

  it('renders a short document whole with no fold control', () => {
    render(<DocumentCard label='验收标准' path='product/ACCEPTANCE.md' content={markdown} />);
    expect(screen.queryByTestId('product-document-expand')).toBeNull();
    expect(screen.queryByTestId('product-document-collapse')).toBeNull();
    expect(screen.getByTestId('product-document').querySelector('[data-collapsed]')).toBeNull();
  });

  it('folds a long document and expands on demand', () => {
    render(<DocumentCard label='产品需求文档' path='product/PRD.md' content={longDoc} />);
    expect(screen.getByTestId('product-document').querySelector('[data-collapsed="true"]')).not.toBeNull();

    fireEvent.click(screen.getByTestId('product-document-expand'));
    expect(screen.queryByTestId('product-document-expand')).toBeNull();
    expect(screen.getByTestId('product-document').querySelector('[data-collapsed]')).toBeNull();
    expect(screen.getByTestId('product-document-collapse')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('product-document-collapse'));
    expect(screen.getByTestId('product-document-expand')).toBeInTheDocument();
  });

  it('keeps the expanded state when switching to the source view', () => {
    render(<DocumentCard label='产品需求文档' path='product/PRD.md' content={longDoc} />);
    fireEvent.click(screen.getByTestId('product-document-expand'));
    fireEvent.click(screen.getByTestId('product-document-source-mode'));
    expect(document.querySelector('pre')?.textContent).toBe(longDoc);
    expect(screen.queryByTestId('product-document-expand')).toBeNull();
    expect(screen.getByTestId('product-document-collapse')).toBeInTheDocument();
  });

  it('trusts the measured height over the heuristic when layout exists', () => {
    const original = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'scrollHeight');
    Object.defineProperty(HTMLElement.prototype, 'scrollHeight', { configurable: true, get: () => 120 });
    try {
      render(<DocumentCard label='产品需求文档' path='product/PRD.md' content={longDoc} />);
      expect(screen.queryByTestId('product-document-expand')).toBeNull();
    } finally {
      if (original) Object.defineProperty(HTMLElement.prototype, 'scrollHeight', original);
      else delete (HTMLElement.prototype as { scrollHeight?: number }).scrollHeight;
    }
  });

  it('opens a long document folded on preview, and choosing a view unfolds it', () => {
    render(<DocumentCard label='产品需求文档' path='product/PRD.md' content={longDoc} />);
    // Entry state: rendered preview, folded, with the fold control visible.
    expect(screen.getByTestId('markdown-view')).toBeInTheDocument();
    expect(document.querySelector('pre')).toBeNull();
    expect(screen.getByTestId('product-document').querySelector('[data-collapsed="true"]')).not.toBeNull();
    expect(screen.getByTestId('product-document-expand')).toBeInTheDocument();

    // Preview is already selected — clicking it opens the fold instead of doing nothing.
    fireEvent.click(screen.getByTestId('product-document-preview-mode'));
    expect(screen.getByTestId('product-document').querySelector('[data-collapsed]')).toBeNull();
    expect(screen.getByTestId('product-document-collapse')).toBeInTheDocument();
    expect(screen.getByTestId('markdown-view')).toBeInTheDocument();
  });

  it('opens the source view unfolded straight from the fold', () => {
    render(<DocumentCard label='产品需求文档' path='product/PRD.md' content={longDoc} />);
    fireEvent.click(screen.getByTestId('product-document-source-mode'));
    expect(document.querySelector('pre')?.textContent).toBe(longDoc);
    expect(screen.getByTestId('product-document').querySelector('[data-collapsed]')).toBeNull();
  });

  it('classifies length without layout', () => {
    expect(documentLooksLong('短文档')).toBe(false);
    expect(documentLooksLong(longDoc)).toBe(true);
    // Very long single lines still fold even with few newlines.
    expect(documentLooksLong('需'.repeat(800))).toBe(true);
  });
});
