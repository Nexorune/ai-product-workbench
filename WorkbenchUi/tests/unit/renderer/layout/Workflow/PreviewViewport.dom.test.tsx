import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import PreviewViewport from '@/renderer/pages/conversation/Preview/components/PreviewViewport';
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
afterEach(cleanup);
describe('responsive website preview', () => {
  it('changes the viewport without remounting or discarding the existing content', () => {
    const { container } = render(
      <PreviewViewport enabled>
        <iframe title='prototype' />
      </PreviewViewport>
    );
    const frame = screen.getByTitle('prototype');
    fireEvent.click(screen.getByRole('button', { name: 'preview.viewport.mobile' }));
    expect(container.querySelector('[data-preview-device="mobile"]')).toBeTruthy();
    expect(screen.getByTitle('prototype')).toBe(frame);
    fireEvent.click(screen.getByRole('button', { name: 'preview.viewport.desktop' }));
    expect(container.querySelector('[data-preview-device="desktop"]')).toBeTruthy();
  });
  it('hides device controls and removes narrow sizing when the content cannot be previewed', () => {
    const { container, rerender } = render(
      <PreviewViewport enabled>
        <span>source</span>
      </PreviewViewport>
    );
    fireEvent.click(screen.getByRole('button', { name: 'preview.viewport.mobile' }));
    rerender(
      <PreviewViewport enabled={false}>
        <span>source</span>
      </PreviewViewport>
    );
    expect(screen.queryByRole('button')).toBeNull();
    expect(container.querySelector('[data-preview-device]')).toBeNull();
    expect(screen.getByText('source')).toBeTruthy();
  });
  it('reserves no blank area when a browser tab is rendered by another layer', () => {
    const { container } = render(<PreviewViewport enabled={false}>{null}</PreviewViewport>);
    expect(container.innerHTML).toBe('');
  });
});
