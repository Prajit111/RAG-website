import React from 'react';

interface MarkdownTextProps {
  text: string;
  onSelectCitation?: (sourceIndex: number) => void;
  activeCitationIndex?: number | null;
}

function renderInlineWithCitations(
  line: string,
  onSelectCitation?: (sourceIndex: number) => void,
  activeCitationIndex?: number | null
): React.ReactNode[] {
  // Split on [Source N] or [Source N, Source M] or **bold** or `code`
  const tokenRegex = /(\[Source\s+\d+(?:\s*,\s*(?:Source\s+)?\d+)*\]|\*\*[^*]+\*\*|`[^`]+`)/g;
  const parts = line.split(tokenRegex);

  return parts.map((part, idx) => {
    if (!part) return null;

    if (part.startsWith('[Source') && part.endsWith(']')) {
      const nums = Array.from(part.matchAll(/\d+/g)).map((m) => parseInt(m[0], 10));
      return (
        <span key={idx} className="inline-flex items-center gap-1 mx-0.5 align-baseline">
          {nums.map((n) => {
            const isActive = activeCitationIndex === n;
            return (
              <button
                key={n}
                type="button"
                onClick={() => onSelectCitation?.(n)}
                className={`inline-flex items-center px-1.5 py-0.5 rounded font-mono text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  isActive
                    ? 'bg-blue-700 text-white'
                    : 'bg-blue-50 text-blue-700 hover:bg-blue-100 border border-blue-200'
                }`}
                title={`Inspect Source ${n} in Source Panel`}
              >
                [{n}]
              </button>
            );
          })}
        </span>
      );
    }

    if (part.startsWith('**') && part.endsWith('**')) {
      return (
        <strong key={idx} className="font-semibold text-slate-900">
          {part.slice(2, -2)}
        </strong>
      );
    }

    if (part.startsWith('`') && part.endsWith('`')) {
      return (
        <code
          key={idx}
          className="px-1 py-0.5 rounded bg-slate-100 text-slate-800 font-mono text-[12px]"
        >
          {part.slice(1, -1)}
        </code>
      );
    }

    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

export const MarkdownText: React.FC<MarkdownTextProps> = ({
  text,
  onSelectCitation,
  activeCitationIndex,
}) => {
  const lines = text.split('\n');
  const elements: React.ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i++;
      continue;
    }

    // Markdown Table block
    if (trimmed.startsWith('|') && trimmed.endsWith('|')) {
      const tableLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('|') && lines[i].trim().endsWith('|')) {
        tableLines.push(lines[i].trim());
        i++;
      }
      const rows = tableLines
        .filter((l) => !/^\|[\s:-]+\|$/.test(l.replace(/\|/g, '|').replace(/[^|\s:-]/g, '') ? l : ''))
        .filter((l) => !/^(\|\s*:?-+:?\s*)+\|$/.test(l))
        .map((l) =>
          l
            .slice(1, -1)
            .split('|')
            .map((cell) => cell.trim())
        );

      if (rows.length > 0) {
        const [header, ...body] = rows;
        elements.push(
          <div key={`tbl-${i}`} className="my-3 overflow-x-auto border border-slate-200 rounded-lg">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200">
                  {header.map((cell, ci) => (
                    <th key={ci} className="px-3 py-2 font-semibold text-slate-700">
                      {renderInlineWithCitations(cell, onSelectCitation, activeCitationIndex)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 bg-white">
                {body.map((row, ri) => (
                  <tr key={ri} className="hover:bg-slate-50/70">
                    {row.map((cell, ci) => (
                      <td key={ci} className="px-3 py-2 text-slate-700 tabular-nums">
                        {renderInlineWithCitations(cell, onSelectCitation, activeCitationIndex)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
      }
      continue;
    }

    // Headings
    const headingMatch = trimmed.match(/^(#{1,3})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const content = headingMatch[2];
      elements.push(
        <div
          key={`h-${i}`}
          className={`font-display font-semibold text-slate-900 mt-3 mb-1 ${
            level === 1 ? 'text-base' : level === 2 ? 'text-sm' : 'text-xs uppercase tracking-wide text-slate-600'
          }`}
        >
          {renderInlineWithCitations(content, onSelectCitation, activeCitationIndex)}
        </div>
      );
      i++;
      continue;
    }

    // Bullet list
    if (trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
      const items: string[] = [];
      while (i < lines.length && (lines[i].trim().startsWith('- ') || lines[i].trim().startsWith('* '))) {
        items.push(lines[i].trim().slice(2));
        i++;
      }
      elements.push(
        <ul key={`ul-${i}`} className="my-2 space-y-1.5 pl-4 list-disc text-slate-700">
          {items.map((item, li) => (
            <li key={li} className="leading-relaxed">
              {renderInlineWithCitations(item, onSelectCitation, activeCitationIndex)}
            </li>
          ))}
        </ul>
      );
      continue;
    }

    // Regular paragraph
    elements.push(
      <p key={`p-${i}`} className="leading-relaxed text-slate-700 my-1.5">
        {renderInlineWithCitations(trimmed, onSelectCitation, activeCitationIndex)}
      </p>
    );
    i++;
  }

  return <div className="text-[14px] space-y-1">{elements}</div>;
};
