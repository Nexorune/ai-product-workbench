import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import React from 'react';
import ProductFlowBar from '@/renderer/pages/conversation/ProductFlow/ProductFlowBar';

describe('ProductFlowBar', () => {
  it('never inserts a panel into the conversation', () => {
    const { container } = render(
      <ProductFlowBar workspace='/tmp/demo' role='product-manager' conversation_id='c1' />
    );
    expect(container).toBeEmptyDOMElement();
  });
});
