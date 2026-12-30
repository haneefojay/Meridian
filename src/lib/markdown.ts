export interface ParsedBlock {
  type: 'h1' | 'h2' | 'h3' | 'hr' | 'p' | 'blockquote' | 'code' | 'ul' | 'ol';
  text?: string;
  items?: Array<{ text: string; isTask?: boolean; checked?: boolean; taskIdx?: number }>;
}

export function parseMarkdownBlocks(content: string): ParsedBlock[] {
  const blocks: ParsedBlock[] = [];
  const lines = (content || '').split('\n');
  let i = 0;
  let taskIdx = 0;

  while (i < lines.length) {
    const raw = lines[i];
    const trimmed = raw.trim();

    if (!trimmed) {
      i++;
      continue;
    }

    if (trimmed.startsWith('```')) {
      const buf: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        buf.push(lines[i]);
        i++;
      }
      i++;
      blocks.push({ type: 'code', text: buf.join('\n') });
      continue;
    }

    if (/^---+$/.test(trimmed)) {
      blocks.push({ type: 'hr' });
      i++;
      continue;
    }

    const hMatch = trimmed.match(/^(#{1,3})\s+(.*)$/);
    if (hMatch) {
      const lvl = hMatch[1].length as 1 | 2 | 3;
      blocks.push({ type: `h${lvl}`, text: hMatch[2] });
      i++;
      continue;
    }

    if (trimmed.startsWith('> ')) {
      const buf: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('> ')) {
        buf.push(lines[i].trim().slice(2));
        i++;
      }
      blocks.push({ type: 'blockquote', text: buf.join(' ') });
      continue;
    }

    if (/^[-*]\s+/.test(trimmed)) {
      const items: NonNullable<ParsedBlock['items']> = [];
      while (i < lines.length && /^[-*]\s+/.test(lines[i].trim())) {
        const line = lines[i].trim();
        const tm = line.match(/^[-*]\s+\[([ xX])\]\s+(.*)$/);
        if (tm) {
          items.push({
            text: tm[2],
            isTask: true,
            checked: tm[1].toLowerCase() === 'x',
            taskIdx: taskIdx++,
          });
        } else {
          items.push({ text: line.replace(/^[-*]\s+/, '') });
        }
        i++;
      }
      blocks.push({ type: 'ul', items });
      continue;
    }

    if (/^\d+\.\s+/.test(trimmed)) {
      const items: NonNullable<ParsedBlock['items']> = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        items.push({ text: lines[i].trim().replace(/^\d+\.\s+/, '') });
        i++;
      }
      blocks.push({ type: 'ol', items });
      continue;
    }

    const pBuf: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !lines[i].trim().startsWith('#') &&
      !lines[i].trim().startsWith('> ') &&
      !lines[i].trim().startsWith('```') &&
      !/^[-*]\s+/.test(lines[i].trim()) &&
      !/^\d+\.\s+/.test(lines[i].trim()) &&
      !/^---+$/.test(lines[i].trim())
    ) {
      pBuf.push(lines[i].trim());
      i++;
    }
    blocks.push({ type: 'p', text: pBuf.join(' ') });
  }

  return blocks;
}

export function toggleMarkdownChecklist(content: string, targetTaskIdx: number): string {
  let seen = 0;
  return (content || '')
    .split('\n')
    .map((line) => {
      const m = line.match(/^(\s*[-*]\s+\[)([ xX])(\]\s+.*)$/);
      if (!m) return line;
      if (seen++ === targetTaskIdx) {
        return `${m[1]}${m[2].toLowerCase() === 'x' ? ' ' : 'x'}${m[3]}`;
      }
      return line;
    })
    .join('\n');
}
