import { describe, expect, it } from 'vitest';
import { hasQuestionPreset, toggleQuestionPreset } from '@/renderer/pages/guid/ProductWorkbench/researchQuestion';

const FLOW = '走一遍从打开到完成一次核心任务的流程，记录页面跳转与关键交互。';
const PRICING = '梳理定价页的档位、计费单位、免费额度与各档限制，区分个人与团队。';

describe('toggleQuestionPreset', () => {
  it('fills the box when it is empty', () => {
    expect(toggleQuestionPreset('', FLOW)).toBe(FLOW);
    expect(toggleQuestionPreset('   ', FLOW)).toBe(FLOW);
  });

  it('appends on its own line when text already exists', () => {
    expect(toggleQuestionPreset(FLOW, PRICING)).toBe(`${FLOW}\n${PRICING}`);
  });

  it('removes the preset on a second click — a misclick must be undoable', () => {
    expect(toggleQuestionPreset(`${FLOW}\n${PRICING}`, FLOW)).toBe(PRICING);
  });

  it('leaves no blank line behind when removing from the middle', () => {
    const brief = `${FLOW}\n${PRICING}\n补充：只看移动端`;
    expect(toggleQuestionPreset(brief, PRICING)).toBe(`${FLOW}\n补充：只看移动端`);
  });

  it('keeps the rest intact when removing the only line', () => {
    expect(toggleQuestionPreset(FLOW, FLOW)).toBe('');
  });

  it('ignores surrounding whitespace on the stored line', () => {
    expect(toggleQuestionPreset(`  ${FLOW}  `, FLOW)).toBe('');
  });

  it('never mutates when the preset is blank', () => {
    expect(toggleQuestionPreset(FLOW, '   ')).toBe(FLOW);
  });
});

describe('hasQuestionPreset', () => {
  it('is true only for a whole-line match', () => {
    expect(hasQuestionPreset(`${FLOW}\n${PRICING}`, PRICING)).toBe(true);
    expect(hasQuestionPreset(FLOW, FLOW)).toBe(true);
  });

  it('does not treat a substring as present', () => {
    // A hand-edited sentence that merely contains the preset wording should not
    // light up the chip, otherwise clicking it would delete the user's wording.
    expect(hasQuestionPreset(`${FLOW}另外补充一些内容`, FLOW)).toBe(false);
  });

  it('is false for an empty box or a blank preset', () => {
    expect(hasQuestionPreset('', FLOW)).toBe(false);
    expect(hasQuestionPreset(FLOW, '')).toBe(false);
  });
});
