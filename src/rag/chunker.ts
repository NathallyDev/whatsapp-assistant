export interface Chunk {
  /** Stable id: "<file>#<n>". */
  id: string;
  source: string;
  /** Breadcrumb of the headings above the chunk, e.g. "Projects > Solar AI". */
  heading: string;
  text: string;
}

export interface ChunkOptions {
  /** Sections longer than this are split on paragraph boundaries. */
  maxChars?: number;
}

const HEADING = /^(#{1,6})\s+(.+?)\s*#*\s*$/;

/**
 * Splits a Markdown document into one chunk per section. Each chunk keeps its heading path,
 * so a chunk like "2025 to present" still says which job it belongs to when retrieved alone.
 */
export function chunkMarkdown(source: string, markdown: string, options: ChunkOptions = {}): Chunk[] {
  const maxChars = options.maxChars ?? 1200;
  const sections: { headings: string[]; lines: string[] }[] = [];
  const stack: string[] = [];
  let current = { headings: [] as string[], lines: [] as string[] };

  for (const line of markdown.replace(/\r\n/g, "\n").split("\n")) {
    const match = HEADING.exec(line);
    if (match) {
      sections.push(current);
      const level = match[1]!.length;
      stack.length = level - 1;
      stack[level - 1] = match[2]!;
      current = { headings: stack.filter(Boolean), lines: [] };
    } else {
      current.lines.push(line);
    }
  }
  sections.push(current);

  const chunks: Chunk[] = [];
  for (const section of sections) {
    const body = section.lines.join("\n").trim();
    if (!body) continue;
    const heading = section.headings.join(" > ");
    for (const piece of splitLongText(body, maxChars)) {
      chunks.push({ id: `${source}#${chunks.length}`, source, heading, text: piece });
    }
  }
  return chunks;
}

function splitLongText(text: string, maxChars: number): string[] {
  if (text.length <= maxChars) return [text];

  const pieces: string[] = [];
  let buffer = "";
  for (const paragraph of text.split(/\n\s*\n/)) {
    const candidate = buffer ? `${buffer}\n\n${paragraph}` : paragraph;
    if (candidate.length > maxChars && buffer) {
      pieces.push(buffer);
      buffer = paragraph;
    } else {
      buffer = candidate;
    }
  }
  if (buffer) pieces.push(buffer);
  return pieces;
}

/** The text that gets embedded: heading for context plus the section body. */
export function embeddingText(chunk: Chunk): string {
  return chunk.heading ? `${chunk.heading}\n\n${chunk.text}` : chunk.text;
}
