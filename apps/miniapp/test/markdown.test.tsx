import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import Markdown, { extractHeadingAnchors } from '../src/components/Markdown';

describe('Markdown', () => {
  it('превращает якоря {#id} в id заголовков', () => {
    const { markdown, anchors } = extractHeadingAnchors('## Отрицание {#negative}\ntext {#junk}');
    expect(markdown).toBe('## Отрицание\ntext ');
    expect(anchors.get('Отрицание')).toBe('negative');
    const { container } = render(<Markdown source={'## Отрицание {#negative}\n\nТекст'} />);
    expect(container.querySelector('h2#negative')?.textContent).toBe('Отрицание');
  });

  it('не исполняет и не показывает HTML, ссылки и картинки', () => {
    const { container } = render(
      <Markdown
        source={
          '<script>alert(1)</script>\n\n<img src=x onerror=alert(1)>\n\n[link](javascript:alert(1)) ![i](http://x/y.png)'
        }
      />,
    );
    expect(container.querySelector('script')).toBeNull();
    expect(container.querySelector('img')).toBeNull();
    expect(container.querySelector('a')).toBeNull();
    expect(container.innerHTML).not.toContain('onerror');
    expect(container.textContent).toContain('link');
  });

  it('оборачивает таблицы в прокручиваемый контейнер', () => {
    const { container } = render(<Markdown source={'| a | b |\n|---|---|\n| 1 | 2 |'} />);
    expect(container.querySelector('.table-scroll > table')).not.toBeNull();
  });
});
