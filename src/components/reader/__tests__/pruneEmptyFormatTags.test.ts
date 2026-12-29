import { describe, expect, it } from 'vitest';
import { pruneEmptyFormatTags } from '../RichEditable';

describe('pruneEmptyFormatTags', () => {
  it('removes empty inline format wrappers and nested empty wrappers', () => {
    const root = document.createElement('div');
    root.innerHTML =
      '前置<span class="fmt-xl"></span>文字<mark class="fmt-hl"><strong></strong></mark><span class="fmt-color-teal"><em><u></u></em></span>尾段';

    pruneEmptyFormatTags(root);

    expect(root.querySelectorAll('span, mark, strong, em, u').length).toBe(0);
    expect(root.textContent).toBe('前置文字尾段');
  });

  it('keeps non-empty format wrappers and wrappers containing <br>', () => {
    const root = document.createElement('div');
    root.innerHTML =
      '<mark class="fmt-hl">重点</mark><span class="fmt-md"><br></span><strong></strong>';

    pruneEmptyFormatTags(root);

    expect(root.querySelectorAll('mark.fmt-hl').length).toBe(1);
    expect(root.querySelectorAll('span.fmt-md').length).toBe(1);
    expect(root.querySelectorAll('strong').length).toBe(0);
  });
});
