import { Fragment, type ReactNode } from 'react';

interface RichTextProps {
  text: string;
}

/** 行内：`code` 与 **加粗**，不引入外部 Markdown 依赖 */
function inlineNodes(text: string, key: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  const codeParts = text.split(/(`[^`]+`)/g);

  codeParts.forEach((part, codeIndex) => {
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      nodes.push(
        <code
          key={`${key}-code-${codeIndex}`}
          className="px-1 py-0.5 rounded bg-white/10 font-mono text-[13px]"
        >
          {part.slice(1, -1)}
        </code>,
      );
      return;
    }

    const boldParts = part.split(/(\*\*[^*]+\*\*)/g);
    boldParts.forEach((segment, boldIndex) => {
      if (segment.startsWith('**') && segment.endsWith('**') && segment.length > 4) {
        nodes.push(<strong key={`${key}-bold-${codeIndex}-${boldIndex}`}>{segment.slice(2, -2)}</strong>);
      } else if (segment.length > 0) {
        nodes.push(<Fragment key={`${key}-text-${codeIndex}-${boldIndex}`}>{segment}</Fragment>);
      }
    });
  });

  return nodes;
}

/**
 * 轻量 Markdown 渲染：标题、列表、代码块、行内代码、加粗。
 * 只做分块渲染，不解析嵌套，够 AI 回复展示用。
 */
export function RichText({ text }: RichTextProps) {
  const lines = text.split('\n');
  const blocks: ReactNode[] = [];
  let index = 0;
  let blockIndex = 0;

  while (index < lines.length) {
    const line = lines[index];
    const key = `block-${blockIndex}`;
    const trimmed = line.trimStart();

    if (trimmed.startsWith('```')) {
      const code: string[] = [];
      index++;
      while (index < lines.length && !lines[index].trimStart().startsWith('```')) {
        code.push(lines[index]);
        index++;
      }
      if (index < lines.length) {
        index++;
      }
      blocks.push(
        <pre
          key={key}
          className="my-1 px-2 py-1.5 rounded bg-black/40 border border-white/10 font-mono text-[12px] whitespace-pre overflow-x-auto"
        >
          {code.join('\n')}
        </pre>,
      );
      blockIndex++;
      continue;
    }

    if (trimmed.startsWith('|')) {
      const tableLines: string[] = [];
      while (index < lines.length && lines[index].trim().startsWith('|')) {
        tableLines.push(lines[index].trim());
        index++;
      }
      const rows = tableLines
        .filter((row) => !/^\|[\s:|-]+\|$/.test(row))
        .map((row) => row.split('|').slice(1, -1).map((cell) => cell.trim()));

      if (rows.length > 0) {
        const header = rows[0];
        const bodyRows = rows.slice(1);
        blocks.push(
          <div key={key} className="my-1 overflow-x-auto">
            <table className="border-collapse text-[12.5px]">
              <thead>
                <tr>
                  {header.map((cell, cellIndex) => (
                    <th
                      key={`${key}-th-${cellIndex}`}
                      className="px-2 py-1 border border-white/10 text-left font-semibold"
                    >
                      {inlineNodes(cell, `${key}-th-${cellIndex}`)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {bodyRows.map((row, rowIndex) => (
                  <tr key={`${key}-row-${rowIndex}`}>
                    {row.map((cell, cellIndex) => (
                      <td
                        key={`${key}-td-${rowIndex}-${cellIndex}`}
                        className="px-2 py-1 border border-white/10 align-top"
                      >
                        {inlineNodes(cell, `${key}-td-${rowIndex}-${cellIndex}`)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>,
        );
      }
      blockIndex++;
      continue;
    }

    const heading = line.match(/^#{1,4}\s+(.+)$/);
    if (heading) {
      blocks.push(
        <div key={key} className="mt-2 mb-1 font-semibold text-[14.5px] text-slate-100">
          {inlineNodes(heading[1], key)}
        </div>,
      );
      blockIndex++;
      index++;
      continue;
    }

    const bullet = line.match(/^[-*]\s+(.+)$/);
    if (bullet) {
      blocks.push(
        <div key={key} className="flex gap-2 pl-1">
          <span className="text-[var(--muted)]">•</span>
          <span className="flex-1 min-w-0">{inlineNodes(bullet[1], key)}</span>
        </div>,
      );
      blockIndex++;
      index++;
      continue;
    }

    if (/^\d+\.\s+/.test(line)) {
      blocks.push(
        <div key={key} className="pl-1">
          {inlineNodes(line, key)}
        </div>,
      );
      blockIndex++;
      index++;
      continue;
    }

    if (line.trim() === '') {
      blocks.push(<div key={key} className="h-1.5" />);
      blockIndex++;
      index++;
      continue;
    }

    blocks.push(<div key={key}>{inlineNodes(line, key)}</div>);
    blockIndex++;
    index++;
  }

  return <div className="space-y-0.5">{blocks}</div>;
}
