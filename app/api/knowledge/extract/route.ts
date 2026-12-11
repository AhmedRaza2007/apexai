import { NextRequest, NextResponse } from 'next/server';
import zlib from 'zlib';
import { validateUploadedFileMeta, sanitizeText, checkRateLimit } from '@/lib/security';
import { chunkDocumentText, computeLocalVector } from '@/lib/ai/knowledge';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Extract text from DOCX ZIP archive (reads word/document.xml using Node built-in zlib)
function extractDocxText(buffer: Buffer): string {
  // Scan ZIP local file headers (PK\x03\x04)
  let offset = 0;
  while (offset + 30 < buffer.length) {
    if (
      buffer[offset] === 0x50 &&
      buffer[offset + 1] === 0x4b &&
      buffer[offset + 2] === 0x03 &&
      buffer[offset + 3] === 0x04
    ) {
      const compressionMethod = buffer.readUInt16LE(offset + 8);
      const compressedSize = buffer.readUInt32LE(offset + 18);
      const fileNameLength = buffer.readUInt16LE(offset + 26);
      const extraLength = buffer.readUInt16LE(offset + 28);
      const nameStart = offset + 30;
      const fileName = buffer.toString('utf8', nameStart, nameStart + fileNameLength);
      const dataStart = nameStart + fileNameLength + extraLength;

      if (fileName === 'word/document.xml' && compressedSize > 0 && dataStart + compressedSize <= buffer.length) {
        const compressedSlice = buffer.subarray(dataStart, dataStart + compressedSize);
        let xml = '';
        if (compressionMethod === 0) {
          xml = compressedSlice.toString('utf8');
        } else if (compressionMethod === 8) {
          xml = zlib.inflateRawSync(compressedSlice).toString('utf8');
        }
        if (xml) {
          return xml
            .replace(/<\/w:p>/g, '\n')
            .replace(/<w:tab\/>/g, '\t')
            .replace(/<[^>]+>/g, '')
            .replace(/&amp;/g, '&')
            .replace(/&lt;/g, '<')
            .replace(/&gt;/g, '>')
            .replace(/&quot;/g, '"')
            .replace(/\n{3,}/g, '\n\n')
            .trim();
        }
      }
      offset = dataStart + Math.max(1, compressedSize);
    } else {
      offset += 1;
    }
  }
  return '';
}

// Extract readable text streams from PDF buffers using FlateDecode decompression & PDF text operators
function extractPdfText(buffer: Buffer): string {
  const rawLatin = buffer.toString('latin1');
  const extractedParts: string[] = [];

  const collectTextOperators = (content: string) => {
    // Match parenthesized strings inside Tj / TJ operators
    const matches = content.match(/\((?:\\.|[^\\()])*\)\s*(?:Tj|'|")|\[(?:[^\]]*)\]\s*TJ/g);
    if (!matches) return;
    for (const m of matches) {
      const strMatches = m.match(/\((?:\\.|[^\\()])*\)/g);
      if (strMatches) {
        const line = strMatches
          .map((s) =>
            s
              .slice(1, -1)
              .replace(/\\n/g, '\n')
              .replace(/\\r/g, '')
              .replace(/\\t/g, ' ')
              .replace(/\\\(/g, '(')
              .replace(/\\\)/g, ')')
              .replace(/\\\\/g, '\\')
          )
          .join('');
        if (line.trim()) extractedParts.push(line);
      }
    }
  };

  // Decompress FlateDecode streams
  const streamRegex = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
  let match: RegExpExecArray | null;
  while ((match = streamRegex.exec(rawLatin)) !== null) {
    const streamData = Buffer.from(match[1], 'latin1');
    try {
      const inflated = zlib.inflateSync(streamData).toString('latin1');
      collectTextOperators(inflated);
    } catch {
      collectTextOperators(match[1]);
    }
  }

  return extractedParts
    .join(' ')
    .replace(/[^\x20-\x7E\n\r\t]/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

export async function POST(req: NextRequest) {
  try {
    const ip = req.headers.get('x-forwarded-for')?.split(',')[0].trim() || 'anonymous';
    const rl = checkRateLimit(`extract-${ip}`, 30, 60000);
    if (!rl.allowed) {
      return NextResponse.json({ error: `Rate limit exceeded. Wait ${rl.resetInSec}s.` }, { status: 429 });
    }

    const formData = await req.formData().catch(() => null);
    const file = formData?.get('file') as File | null;
    if (!file) {
      return NextResponse.json({ error: 'No file provided.' }, { status: 400 });
    }

    const validation = validateUploadedFileMeta(file.name, file.type, file.size);
    if (!validation.valid) {
      return NextResponse.json({ error: validation.error }, { status: 400 });
    }

    if (validation.isImage) {
      return NextResponse.json(
        { error: 'Image files should be attached in Chat Vision mode rather than Knowledge Studio text extraction.' },
        { status: 400 }
      );
    }

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    let extractedText = '';

    if (validation.ext === 'docx') {
      extractedText = extractDocxText(buffer);
    } else if (validation.ext === 'pdf') {
      extractedText = extractPdfText(buffer);
    } else {
      extractedText = buffer.toString('utf8');
    }

    extractedText = sanitizeText(extractedText, 150000);

    if (!extractedText || extractedText.length < 10) {
      return NextResponse.json(
        {
          error:
            validation.ext === 'pdf'
              ? 'Could not extract selectable text from this PDF (it may be scanned/image-based or encrypted). Try exporting as TXT/MD or pasting the text.'
              : 'Document contained no readable text.',
        },
        { status: 422 }
      );
    }

    const chunks = chunkDocumentText(extractedText);
    const chunkVectors = chunks.map((c) => computeLocalVector(c));

    return NextResponse.json({
      success: true,
      document: {
        name: sanitizeText(file.name, 140),
        type: validation.ext,
        sizeBytes: file.size,
        content: extractedText,
        chunks,
        chunkVectors,
        embeddingMethod: 'local-vector',
      },
    });
  } catch (error) {
    console.error('Document extraction error:', error);
    return NextResponse.json({ error: 'Failed to extract document contents.' }, { status: 500 });
  }
}
