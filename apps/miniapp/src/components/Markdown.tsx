import { Children, type ReactNode, isValidElement, useMemo } from 'react';
import ReactMarkdown, { type Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';

const ANCHOR = /\s*\{#([a-z0-9-]+)\}\s*$/;

/**
 * Якоря правил `{#anchor}` в конце заголовков (CNT-01) превращаются в id заголовков: ссылка
 * «Правило» из упражнения открывает теорию на нужном месте (FE-07). Прочие `{#…}` удаляются.
 */
export function extractHeadingAnchors(markdown: string): {
  markdown: string;
  anchors: Map<string, string>;
} {
  const anchors = new Map<string, string>();
  const lines = markdown.split('\n').map((line) => {
    const heading = /^(#{1,6})\s+(.*)$/.exec(line);
    if (heading) {
      const m = ANCHOR.exec(heading[2] as string);
      if (m) {
        const text = (heading[2] as string).replace(ANCHOR, '');
        anchors.set(text.trim(), m[1] as string);
        return `${heading[1]} ${text}`;
      }
    }
    return line.replace(/\{#[a-z0-9-]+\}/g, '');
  });
  return { markdown: lines.join('\n'), anchors };
}

function textOf(node: ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(textOf).join('');
  if (isValidElement<{ children?: ReactNode }>(node)) return textOf(node.props.children);
  return '';
}

/** Markdown без HTML: сырые теги не исполняются и не отображаются (skipHtml). */
export default function Markdown({ source }: { source: string }) {
  const { markdown, anchors } = useMemo(() => extractHeadingAnchors(source), [source]);
  const components = useMemo<Components>(() => {
    const heading =
      (Tag: 'h2' | 'h3' | 'h4') =>
      ({ children }: { children?: ReactNode }) => (
        <Tag id={anchors.get(textOf(Children.toArray(children)).trim())} className="scroll-mt-4">
          {children}
        </Tag>
      );
    return {
      h1: heading('h2'),
      h2: heading('h2'),
      h3: heading('h3'),
      h4: heading('h4'),
      table: ({ children }) => (
        <div className="table-scroll">
          <table>{children}</table>
        </div>
      ),
      a: ({ children }) => <span>{children}</span>,
      img: () => null,
    };
  }, [anchors]);
  return (
    <div className="prose-theory">
      <ReactMarkdown remarkPlugins={[remarkGfm]} skipHtml components={components}>
        {markdown}
      </ReactMarkdown>
    </div>
  );
}
