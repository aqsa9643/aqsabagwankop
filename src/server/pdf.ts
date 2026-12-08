import zlib from 'node:zlib';

export interface ExtractedPdfResult {
  text: string;
  pageCount: number;
}

function decodePdfLiteralString(raw: string): string {
  return raw
    .replace(/\\n/g, '\n')
    .replace(/\\r/g, '\r')
    .replace(/\\t/g, '\t')
    .replace(/\\\(/g, '(')
    .replace(/\\\)/g, ')')
    .replace(/\\\\/g, '\\')
    .replace(/\\([0-7]{1,3})/g, (_, oct: string) => String.fromCharCode(parseInt(oct, 8)));
}

function extractTextOperators(chunk: string): string[] {
  const pieces: string[] = [];
  // Match literal strings inside (...) followed by Tj or inside [...] TJ
  const literalRegex = /\(([^()\\]*(?:\\.[^()\\]*)*)\)/g;
  const blocks = chunk.match(/BT[\s\S]*?ET/g) || [chunk];

  for (const block of blocks) {
    let match: RegExpExecArray | null;
    while ((match = literalRegex.exec(block)) !== null) {
      const decoded = decodePdfLiteralString(match[1]).replace(/[^\x20-\x7E\n\r\t]/g, ' ').trim();
      if (decoded.length > 0) {
        pieces.push(decoded);
      }
    }
  }
  return pieces;
}

export function extractPdfText(buffer: Buffer): ExtractedPdfResult {
  const header = buffer.subarray(0, 8).toString('latin1');
  if (!header.startsWith('%PDF-')) {
    throw new Error('Invalid PDF file header. Please upload a valid PDF document.');
  }

  const latin = buffer.toString('latin1');
  const pageMatches = latin.match(/\/Type\s*\/Page\b/g);
  const pageCount = Math.max(pageMatches ? pageMatches.length : 1, 1);

  const collected: string[] = [];
  const streamRegex = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
  let streamMatch: RegExpExecArray | null;

  while ((streamMatch = streamRegex.exec(latin)) !== null) {
    const startOffset = streamMatch.index;
    const dictLookback = latin.slice(Math.max(0, startOffset - 300), startOffset);
    const streamBytes = Buffer.from(streamMatch[1], 'latin1');

    let decodedContent = '';
    if (/\/FlateDecode/.test(dictLookback)) {
      try {
        const inflated = zlib.inflateSync(streamBytes);
        decodedContent = inflated.toString('latin1');
      } catch {
        try {
          const inflatedRaw = zlib.inflateRawSync(streamBytes);
          decodedContent = inflatedRaw.toString('latin1');
        } catch {
          decodedContent = '';
        }
      }
    } else {
      decodedContent = streamMatch[1];
    }

    if (decodedContent) {
      const pieces = extractTextOperators(decodedContent);
      if (pieces.length > 0) {
        collected.push(pieces.join(' '));
      }
    }
  }

  // Fallback scan if streams didn't match standard format
  if (collected.length === 0) {
    const fallbackPieces = extractTextOperators(latin);
    if (fallbackPieces.length > 0) {
      collected.push(fallbackPieces.join(' '));
    }
  }

  const text = collected
    .join('\n')
    .replace(/\s{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return { text, pageCount };
}
