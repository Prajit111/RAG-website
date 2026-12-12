import fs from 'fs';
import path from 'path';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import type {
  CitationItem,
  CleaningStats,
  DocCategory,
  DocumentChunk,
  EvaluationSnapshot,
  GoldenEvalResult,
  GoldenQuestion,
  IdkLogEntry,
  MessageFeedback,
  PublicChunk,
  QueryTrace,
  RagSettings,
  RetrievedCandidate,
  SourceDocument,
} from '../src/types/rag.ts';
import { SEED_DOCUMENTS, SEED_GOLDEN_SET } from './seedCorpus.ts';

interface PersistedState {
  settings: RagSettings;
  documents: SourceDocument[];
  chunks: DocumentChunk[];
  idkLogs: IdkLogEntry[];
  goldenSet: GoldenQuestion[];
  lastEvaluation: EvaluationSnapshot | null;
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const STATE_FILE = path.join(DATA_DIR, 'rag_state.json');

const DEFAULT_SETTINGS: RagSettings = {
  chunkSize: 700,
  chunkOverlap: 120,
  minChunkChars: 80,
  topKRetrieve: 12,
  topKFinal: 5,
  similarityThreshold: 0.72,
  rerankScoreThreshold: 0.35,
};

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error(
      'GEMINI_API_KEY is not configured. Add your API key in Settings > Secrets to run live embeddings and grounded generation.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function withRetry<T>(fn: () => Promise<T>, retries = 2): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await fn();
    } catch (err: unknown) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      if (
        attempt === retries ||
        msg.includes('API_KEY_INVALID') ||
        msg.includes('PERMISSION_DENIED') ||
        msg.includes('not configured')
      ) {
        throw err;
      }
      await new Promise((resolve) => setTimeout(resolve, 400 * Math.pow(2, attempt)));
    }
  }
  throw lastError;
}

export function cleanPageText(rawText: string): {
  cleanedText: string;
  stats: CleaningStats;
} {
  let dehyphenatedCount = 0;
  let removedHeadersCount = 0;
  let collapsedSpacesCount = 0;

  let text = rawText.replace(/\r\n/g, '\n');

  text = text.replace(/-\n(?=[a-z])/g, () => {
    dehyphenatedCount++;
    return '';
  });

  const beforeSpaceCollapse = text;
  text = text.replace(/[ \t]{2,}/g, ' ');
  text = text.replace(/\n{3,}/g, '\n\n');
  if (beforeSpaceCollapse !== text) {
    collapsedSpacesCount++;
  }

  const lines = text.split('\n');
  const cleanedLines: string[] = [];

  for (const line of lines) {
    const trimmed = line.trim();
    const isPageMarker = /^PAGE\s+\d+$/i.test(trimmed);
    const isUpperArtifact =
      trimmed.length > 0 &&
      trimmed.length < 36 &&
      !trimmed.startsWith('|') &&
      !trimmed.startsWith('#') &&
      !trimmed.startsWith('-') &&
      trimmed === trimmed.toUpperCase() &&
      /[A-Z]/.test(trimmed);

    if (isUpperArtifact && !isPageMarker) {
      removedHeadersCount++;
      continue;
    }
    cleanedLines.push(line);
  }

  const tablesMatches = text.match(/(?:^\|.+\|\s*\n)+/gm);
  const tablesExtractedCount = tablesMatches ? tablesMatches.length : 0;

  return {
    cleanedText: cleanedLines.join('\n').trim(),
    stats: {
      dehyphenatedCount,
      removedHeadersCount,
      collapsedSpacesCount,
      tablesExtractedCount,
    },
  };
}

function splitRecursive(text: string, chunkSize: number, chunkOverlap: number): string[] {
  const separators = ['\n## ', '\n### ', '\n\n', '\n', '. ', ' '];

  function splitBySeparators(segment: string, sepIndex: number): string[] {
    const trimmed = segment.trim();
    if (!trimmed) return [];
    if (trimmed.length <= chunkSize || sepIndex >= separators.length) {
      return [trimmed];
    }

    const sep = separators[sepIndex];
    const parts = trimmed.split(sep);
    if (parts.length <= 1) {
      return splitBySeparators(trimmed, sepIndex + 1);
    }

    const merged: string[] = [];
    let current = '';

    for (let i = 0; i < parts.length; i++) {
      const piece = i === 0 ? parts[i] : (sep.startsWith('\n') ? sep.trimStart() : '') + parts[i];
      const prefix = i > 0 && sep.startsWith('\n') ? '\n' : i > 0 ? sep : '';
      const candidate = current ? `${current}${prefix}${parts[i]}` : piece;

      if (candidate.length <= chunkSize) {
        current = candidate;
      } else {
        if (current) merged.push(current.trim());
        if (parts[i].length > chunkSize) {
          const sub = splitBySeparators(parts[i], sepIndex + 1);
          merged.push(...sub);
          current = '';
        } else {
          current = (i > 0 && sep.startsWith('\n') ? sep.trimStart() : '') + parts[i];
        }
      }
    }
    if (current.trim()) merged.push(current.trim());
    return merged;
  }

  const rawSplits = splitBySeparators(text, 0);
  if (chunkOverlap <= 0 || rawSplits.length <= 1) {
    return rawSplits;
  }

  const overlapped: string[] = [];
  for (let i = 0; i < rawSplits.length; i++) {
    let chunk = rawSplits[i];
    if (i > 0) {
      const prev = rawSplits[i - 1];
      const tail = prev.slice(Math.max(0, prev.length - chunkOverlap)).trim();
      if (tail && !chunk.startsWith(tail) && chunk.length + tail.length + 1 <= chunkSize + chunkOverlap) {
        chunk = `${tail}\n${chunk}`;
      }
    }
    overlapped.push(chunk);
  }
  return overlapped;
}

export function chunkDocument(
  doc: Pick<SourceDocument, 'id' | 'fileName' | 'cleanedText'>,
  settings: RagSettings
): DocumentChunk[] {
  const lines = doc.cleanedText.split('\n');
  let currentPage = 1;
  let currentSection = '';

  interface Block {
    type: 'prose' | 'table';
    page: number;
    section: string;
    text: string;
  }

  const blocks: Block[] = [];
  let proseBuffer: string[] = [];
  let tableBuffer: string[] = [];

  const flushProse = () => {
    const joined = proseBuffer.join('\n').trim();
    if (joined) {
      blocks.push({
        type: 'prose',
        page: currentPage,
        section: currentSection,
        text: joined,
      });
    }
    proseBuffer = [];
  };

  const flushTable = () => {
    const joined = tableBuffer.join('\n').trim();
    if (joined) {
      blocks.push({
        type: 'table',
        page: currentPage,
        section: currentSection,
        text: joined,
      });
    }
    tableBuffer = [];
  };

  for (const line of lines) {
    const trimmed = line.trim();
    const pageMatch = trimmed.match(/^PAGE\s+(\d+)$/i);
    if (pageMatch) {
      flushTable();
      flushProse();
      currentPage = parseInt(pageMatch[1], 10);
      continue;
    }

    const headingMatch = trimmed.match(/^#{1,3}\s+(.+)$/);
    if (headingMatch) {
      flushTable();
      if (proseBuffer.length > 0) {
        flushProse();
      }
      currentSection = headingMatch[1].trim();
      proseBuffer.push(line);
      continue;
    }

    if (trimmed.startsWith('|') && trimmed.endsWith('|')) {
      if (proseBuffer.length > 0) {
        flushProse();
      }
      tableBuffer.push(line);
    } else {
      if (tableBuffer.length > 0) {
        flushTable();
      }
      proseBuffer.push(line);
    }
  }
  flushTable();
  flushProse();

  const chunks: DocumentChunk[] = [];
  let chunkCounter = 0;

  for (const block of blocks) {
    if (block.type === 'table') {
      if (block.text.length >= settings.minChunkChars) {
        const tableContent = block.section ? `${block.section}\n\n${block.text}` : block.text;
        chunks.push({
          id: `${doc.id}-chunk-${chunkCounter}`,
          documentId: doc.id,
          sourceFile: doc.fileName,
          chunkIndex: chunkCounter,
          page: block.page,
          sectionGuess: block.section || 'Structured Table',
          contentType: 'table',
          content: tableContent,
          tokenCount: Math.max(1, Math.round(tableContent.length / 4)),
        });
        chunkCounter++;
      }
      continue;
    }

    const pieces = splitRecursive(block.text, settings.chunkSize, settings.chunkOverlap);
    for (const piece of pieces) {
      if (piece.length < settings.minChunkChars) continue;
      chunks.push({
        id: `${doc.id}-chunk-${chunkCounter}`,
        documentId: doc.id,
        sourceFile: doc.fileName,
        chunkIndex: chunkCounter,
        page: block.page,
        sectionGuess: block.section || guessSection(piece),
        contentType: 'prose',
        content: piece,
        tokenCount: Math.max(1, Math.round(piece.length / 4)),
      });
      chunkCounter++;
    }
  }

  return chunks;
}

function guessSection(text: string): string {
  const first = text.split('\n')[0].replace(/^#+\s*/, '').trim();
  if (first.length > 3 && first.length < 110) {
    return first;
  }
  return 'General Section';
}

function cosineSimilarity(a: number[], b: number[]): number {
  if (!a.length || !b.length || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom === 0 ? 0 : dot / denom;
}

function lexicalOverlapScore(query: string, content: string): number {
  const stop = new Set([
    'what', 'when', 'where', 'which', 'who', 'whom', 'whose', 'why', 'how',
    'the', 'and', 'for', 'are', 'was', 'were', 'with', 'from', 'that', 'this',
    'does', 'did', 'can', 'could', 'would', 'should', 'about', 'into', 'than',
    'there', 'their', 'they', 'been', 'have', 'has', 'had', 'not', 'but',
  ]);
  const tokenize = (s: string) =>
    s
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((t) => t.length > 2 && !stop.has(t));

  const qTokens = Array.from(new Set(tokenize(query)));
  if (qTokens.length === 0) return 0;
  const cLower = content.toLowerCase();
  let hits = 0;
  for (const tok of qTokens) {
    if (cLower.includes(tok)) hits++;
  }
  return hits / qTokens.length;
}

function stripEmbedding(chunk: DocumentChunk): PublicChunk {
  const { embedding: _ignored, ...rest } = chunk;
  return rest;
}

class RagEngine {
  private state: PersistedState;
  private embeddingPromise: Promise<void> | null = null;

  constructor() {
    this.state = this.loadOrSeedState();
  }

  private loadOrSeedState(): PersistedState {
    try {
      if (fs.existsSync(STATE_FILE)) {
        const raw = fs.readFileSync(STATE_FILE, 'utf-8');
        const parsed = JSON.parse(raw) as PersistedState;
        if (parsed.documents && parsed.chunks && parsed.settings) {
          return parsed;
        }
      }
    } catch (err) {
      console.error('Failed to load persisted state, reseeding:', err);
    }

    const settings = { ...DEFAULT_SETTINGS };
    const documents: SourceDocument[] = [];
    const chunks: DocumentChunk[] = [];

    for (const seed of SEED_DOCUMENTS) {
      const { cleanedText, stats } = cleanPageText(seed.rawText);
      const docChunks = chunkDocument(
        { id: seed.id, fileName: seed.fileName, cleanedText },
        settings
      );
      const pageNumbers = docChunks.map((c) => c.page);
      const pageCount = pageNumbers.length > 0 ? Math.max(...pageNumbers) : 1;

      documents.push({
        id: seed.id,
        title: seed.title,
        fileName: seed.fileName,
        fileType: seed.fileType,
        docCategory: seed.docCategory,
        rawText: seed.rawText,
        cleanedText,
        cleaningStats: stats,
        pageCount,
        chunkCount: docChunks.length,
        ingestedAt: '2026-10-01T09:00:00.000Z',
        embedded: false,
      });
      chunks.push(...docChunks);
    }

    const initial: PersistedState = {
      settings,
      documents,
      chunks,
      idkLogs: [],
      goldenSet: [...SEED_GOLDEN_SET],
      lastEvaluation: null,
    };

    this.saveState(initial);
    return initial;
  }

  private saveState(stateToSave: PersistedState = this.state): void {
    try {
      fs.mkdirSync(DATA_DIR, { recursive: true });
      fs.writeFileSync(STATE_FILE, JSON.stringify(stateToSave, null, 2), 'utf-8');
    } catch (err) {
      console.error('Failed to save state:', err);
    }
  }

  public getPublicState() {
    const recentWindow = this.state.idkLogs.slice(-200);
    const idkCount = recentWindow.filter((l) => l.abstained).length;
    const idkRate = recentWindow.length > 0 ? idkCount / recentWindow.length : 0;
    const embeddedChunks = this.state.chunks.filter((c) => Array.isArray(c.embedding) && c.embedding.length > 0).length;

    return {
      settings: this.state.settings,
      documents: this.state.documents,
      chunks: this.state.chunks.map(stripEmbedding),
      idkLogs: [...this.state.idkLogs].reverse(),
      idkRate,
      totalQueries: recentWindow.length,
      embeddedChunks,
      totalChunks: this.state.chunks.length,
      goldenSet: this.state.goldenSet,
      lastEvaluation: this.state.lastEvaluation,
    };
  }

  public async embedTexts(texts: string[]): Promise<number[][]> {
    if (texts.length === 0) return [];
    const ai = getAiClient();
    const vectors: number[][] = [];
    const concurrency = 5;

    for (let i = 0; i < texts.length; i += concurrency) {
      const slice = texts.slice(i, i + concurrency);
      const batchVectors = await Promise.all(
        slice.map(async (text) => {
          const res = await withRetry(() =>
            ai.models.embedContent({
              model: 'gemini-embedding-2',
              contents: text,
            })
          );
          const values = res.embeddings?.[0]?.values;
          if (!values || values.length === 0) {
            throw new Error('Gemini embedding API returned an empty vector.');
          }
          return values;
        })
      );
      vectors.push(...batchVectors);
    }
    return vectors;
  }

  public async ensureAllChunksEmbedded(): Promise<void> {
    if (this.embeddingPromise) {
      return this.embeddingPromise;
    }

    const pending = this.state.chunks.filter((c) => !c.embedding || c.embedding.length === 0);
    if (pending.length === 0) return;

    this.embeddingPromise = (async () => {
      try {
        const texts = pending.map(
          (c) => `[${c.sourceFile} · ${c.sectionGuess}]\n${c.content}`
        );
        const vectors = await this.embedTexts(texts);
        for (let i = 0; i < pending.length; i++) {
          pending[i].embedding = vectors[i];
        }
        for (const doc of this.state.documents) {
          const docChunks = this.state.chunks.filter((c) => c.documentId === doc.id);
          doc.embedded = docChunks.length > 0 && docChunks.every((c) => c.embedding && c.embedding.length > 0);
        }
        this.saveState();
      } finally {
        this.embeddingPromise = null;
      }
    })();

    return this.embeddingPromise;
  }

  public async updateSettings(partial: Partial<RagSettings>): Promise<{ rechunked: boolean }> {
    const prev = this.state.settings;
    const chunkParamsChanged =
      (partial.chunkSize !== undefined && partial.chunkSize !== prev.chunkSize) ||
      (partial.chunkOverlap !== undefined && partial.chunkOverlap !== prev.chunkOverlap) ||
      (partial.minChunkChars !== undefined && partial.minChunkChars !== prev.minChunkChars);

    this.state.settings = {
      ...prev,
      ...partial,
    };

    if (chunkParamsChanged) {
      const rebuiltChunks: DocumentChunk[] = [];
      for (const doc of this.state.documents) {
        const docChunks = chunkDocument(
          { id: doc.id, fileName: doc.fileName, cleanedText: doc.cleanedText },
          this.state.settings
        );
        doc.chunkCount = docChunks.length;
        doc.embedded = false;
        rebuiltChunks.push(...docChunks);
      }
      this.state.chunks = rebuiltChunks;
    }

    this.saveState();
    return { rechunked: chunkParamsChanged };
  }

  public async ingestDocument(input: {
    title: string;
    fileName: string;
    fileType: string;
    docCategory: DocCategory;
    rawText?: string;
    pdfBase64?: string;
  }): Promise<SourceDocument> {
    let rawText = input.rawText ?? '';

    if (input.pdfBase64) {
      const ai = getAiClient();
      const extracted = await withRetry(() =>
        ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: {
            parts: [
              {
                inlineData: {
                  mimeType: 'application/pdf',
                  data: input.pdfBase64!,
                },
              },
              {
                text: 'Extract all text from this PDF faithfully in reading order. Insert "PAGE N" markers before each page (e.g. PAGE 1, PAGE 2). Preserve headings with Markdown ## / ### and convert any tables cleanly into Markdown tables. Return only the extracted document text.',
              },
            ],
          },
          config: {
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          },
        })
      );
      rawText = (extracted.text ?? '').trim();
      if (!rawText) {
        throw new Error('Could not extract readable text from the uploaded PDF.');
      }
    }

    if (!rawText.trim()) {
      throw new Error('Document content is empty.');
    }

    const id = `doc-${Date.now()}`;
    const { cleanedText, stats } = cleanPageText(rawText);
    const newChunks = chunkDocument(
      { id, fileName: input.fileName, cleanedText },
      this.state.settings
    );

    if (newChunks.length === 0) {
      throw new Error(
        `Document produced 0 chunks above MIN_CHUNK_CHARS (${this.state.settings.minChunkChars}). Provide slightly longer text or lower MIN_CHUNK_CHARS.`
      );
    }

    const texts = newChunks.map((c) => `[${c.sourceFile} · ${c.sectionGuess}]\n${c.content}`);
    const vectors = await this.embedTexts(texts);
    for (let i = 0; i < newChunks.length; i++) {
      newChunks[i].embedding = vectors[i];
    }

    const pages = newChunks.map((c) => c.page);
    const doc: SourceDocument = {
      id,
      title: input.title || input.fileName,
      fileName: input.fileName,
      fileType: input.fileType,
      docCategory: input.docCategory,
      rawText,
      cleanedText,
      cleaningStats: stats,
      pageCount: pages.length ? Math.max(...pages) : 1,
      chunkCount: newChunks.length,
      ingestedAt: new Date().toISOString(),
      embedded: true,
    };

    this.state.documents.push(doc);
    this.state.chunks.push(...newChunks);
    this.saveState();
    return doc;
  }

  public deleteDocument(docId: string): void {
    this.state.documents = this.state.documents.filter((d) => d.id !== docId);
    this.state.chunks = this.state.chunks.filter((c) => c.documentId !== docId);
    this.saveState();
  }

  public resetCorpus(): void {
    if (fs.existsSync(STATE_FILE)) {
      fs.unlinkSync(STATE_FILE);
    }
    this.state = this.loadOrSeedState();
  }

  private async rerankCandidates(
    question: string,
    candidates: Array<{ chunk: DocumentChunk; cosineScore: number; lexicalScore: number }>
  ): Promise<Map<string, { rerankScore: number; rationale: string }>> {
    const ai = getAiClient();
    const candidateBlock = candidates
      .map(
        (c, idx) =>
          `[${idx}] chunkId="${c.chunk.id}" (${c.chunk.sourceFile}, p.${c.chunk.page})\n${c.chunk.content}`
      )
      .join('\n\n---\n\n');

    const response = await withRetry(() =>
      ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `You are a strict cross-encoder relevance scorer for a Retrieval-Augmented Generation threshold gate.
Given a user question and candidate context chunks, assign each chunk a relevance score from 0.00 to 1.00:
- 0.85 to 1.00: Directly contains explicit facts needed to answer the question.
- 0.65 to 0.84: Contains partial or closely supporting facts for the question.
- 0.30 to 0.64: Mentions related concepts or keywords, but cannot answer the specific question.
- 0.00 to 0.29: Unrelated or out-of-scope for the question.

Be strict: if the question asks about a topic NOT covered in the chunks (e.g. parking permits, external trivia, unsupported languages), score ALL chunks <= 0.25.

Question: ${question}

Candidates:
${candidateBlock}`,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                chunkId: { type: Type.STRING },
                rerankScore: { type: Type.NUMBER },
                rationale: { type: Type.STRING },
              },
              required: ['chunkId', 'rerankScore', 'rationale'],
            },
          },
        },
      })
    );

    const parsed = JSON.parse((response.text ?? '[]').trim()) as Array<{
      chunkId: string;
      rerankScore: number;
      rationale: string;
    }>;

    const map = new Map<string, { rerankScore: number; rationale: string }>();
    for (const item of parsed) {
      map.set(item.chunkId, {
        rerankScore: Math.max(0, Math.min(1, Number(item.rerankScore) || 0)),
        rationale: item.rationale || '',
      });
    }
    return map;
  }

  public async retrieve(question: string): Promise<{
    trace: QueryTrace;
    selectedChunks: Array<{ chunk: PublicChunk; combinedScore: number; cosineScore: number; rerankScore: number }>;
  }> {
    await this.ensureAllChunksEmbedded();

    const embedStart = Date.now();
    const [queryVector] = await this.embedTexts([question]);
    const embeddingLatencyMs = Date.now() - embedStart;

    const retrieveStart = Date.now();
    const scoredStage1 = this.state.chunks.map((chunk) => {
      const cosineScore = cosineSimilarity(queryVector, chunk.embedding ?? []);
      const lexicalScore = lexicalOverlapScore(question, chunk.content);
      return { chunk, cosineScore, lexicalScore };
    });

    scoredStage1.sort((a, b) => {
      const scoreA = 0.8 * a.cosineScore + 0.2 * a.lexicalScore;
      const scoreB = 0.8 * b.cosineScore + 0.2 * b.lexicalScore;
      return scoreB - scoreA;
    });

    const stage1Top = scoredStage1.slice(0, this.state.settings.topKRetrieve);

    if (stage1Top.length === 0) {
      return {
        trace: {
          query: question,
          embeddingLatencyMs,
          retrievalLatencyMs: Date.now() - retrieveStart,
          generationLatencyMs: 0,
          totalCandidates: 0,
          passedThresholdCount: 0,
          topScore: 0,
          thresholdUsed: this.state.settings.similarityThreshold,
          shouldAbstain: true,
          reason: 'no_results',
          candidates: [],
        },
        selectedChunks: [],
      };
    }

    const rerankMap = await this.rerankCandidates(question, stage1Top);

    const evaluated: RetrievedCandidate[] = stage1Top.map((item) => {
      const rr = rerankMap.get(item.chunk.id) ?? { rerankScore: item.cosineScore, rationale: '' };
      // Calibrate cosine (typically 0.45-0.85 for text embeddings) + cross-encoder rerank score
      const calibratedCosine = Math.max(0, Math.min(1, (item.cosineScore - 0.25) / 0.55));
      const combinedScore = Number(
        (0.3 * calibratedCosine + 0.7 * rr.rerankScore).toFixed(4)
      );
      const passedGate =
        combinedScore >= this.state.settings.similarityThreshold &&
        rr.rerankScore >= this.state.settings.rerankScoreThreshold;

      return {
        chunk: stripEmbedding(item.chunk),
        cosineScore: Number(item.cosineScore.toFixed(4)),
        lexicalScore: Number(item.lexicalScore.toFixed(4)),
        rerankScore: Number(rr.rerankScore.toFixed(4)),
        combinedScore,
        passedGate,
        selected: false,
        rationale: rr.rationale,
      };
    });

    evaluated.sort((a, b) => b.combinedScore - a.combinedScore);

    const passed = evaluated.filter((c) => c.passedGate);
    const selected = passed.slice(0, this.state.settings.topKFinal);
    for (const s of selected) {
      s.selected = true;
    }

    const retrievalLatencyMs = Date.now() - retrieveStart;
    const topScore = evaluated[0]?.combinedScore ?? 0;
    const shouldAbstain = selected.length === 0;
    const reason = shouldAbstain
      ? `below_threshold (top=${topScore.toFixed(2)} < ${this.state.settings.similarityThreshold.toFixed(2)})`
      : 'ok';

    return {
      trace: {
        query: question,
        embeddingLatencyMs,
        retrievalLatencyMs,
        generationLatencyMs: 0,
        totalCandidates: evaluated.length,
        passedThresholdCount: passed.length,
        topScore,
        thresholdUsed: this.state.settings.similarityThreshold,
        shouldAbstain,
        reason,
        candidates: evaluated,
      },
      selectedChunks: selected.map((s) => ({
        chunk: s.chunk,
        combinedScore: s.combinedScore,
        cosineScore: s.cosineScore,
        rerankScore: s.rerankScore,
      })),
    };
  }

  public async answerQuestion(
    question: string,
    recordLog = true
  ): Promise<{
    answer: string;
    abstained: boolean;
    confidence: 'high' | 'medium' | 'abstained';
    topScore: number;
    citations: CitationItem[];
    trace: QueryTrace;
    logId?: string;
  }> {
    const { trace, selectedChunks } = await this.retrieve(question);

    let answer = '';
    let abstained = trace.shouldAbstain;
    let citations: CitationItem[] = [];

    if (trace.shouldAbstain) {
      answer = `I don't know based on the available course materials. No retrieved chunks cleared the relevance gate (top score: ${trace.topScore.toFixed(2)} vs threshold ${trace.thresholdUsed.toFixed(2)}).`;
    } else {
      const genStart = Date.now();
      const ai = getAiClient();

      const contextText = selectedChunks
        .map((item, idx) => {
          const n = idx + 1;
          return `[Source ${n}] (${item.chunk.sourceFile}, p.${item.chunk.page}, ${item.chunk.sectionGuess})\n${item.chunk.content}`;
        })
        .join('\n\n---\n\n');

      const systemInstruction = `You are a rigorous course-material assistant. Answer the user's question USING ONLY the provided context chunks.
Every factual claim MUST cite its source inline using [Source N] notation (e.g., [Source 1], [Source 2]).
Preserve exact numbers, dates, percentages, and equations from the sources.
If the provided context does NOT contain enough information to answer the question, respond EXACTLY:
"I don't know based on the available course materials."
Do not use outside knowledge. Do not extrapolate or guess.`;

      const genRes = await withRetry(() =>
        ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: `Context chunks:\n${contextText}\n\nQuestion: ${question}\n\nAnswer with citations:`,
          config: {
            systemInstruction,
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          },
        })
      );

      trace.generationLatencyMs = Date.now() - genStart;
      answer = (genRes.text ?? '').trim();

      if (
        !answer ||
        answer.toLowerCase().includes("i don't know based on the available course materials")
      ) {
        abstained = true;
        trace.shouldAbstain = true;
        trace.reason = 'generator_abstained_insufficient_context';
      }

      citations = selectedChunks.map((item, idx) => ({
        sourceIndex: idx + 1,
        chunkId: item.chunk.id,
        file: item.chunk.sourceFile,
        page: item.chunk.page,
        section: item.chunk.sectionGuess,
        contentType: item.chunk.contentType,
        score: item.combinedScore,
        cosineScore: item.cosineScore,
        rerankScore: item.rerankScore,
        content: item.chunk.content,
      }));
    }

    const confidence: 'high' | 'medium' | 'abstained' = abstained
      ? 'abstained'
      : trace.topScore >= 0.85
        ? 'high'
        : 'medium';

    let logId: string | undefined;
    if (recordLog) {
      logId = `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      this.state.idkLogs.push({
        id: logId,
        timestamp: new Date().toISOString(),
        question,
        abstained,
        topScore: trace.topScore,
        thresholdUsed: trace.thresholdUsed,
        gateReason: trace.reason,
        answerPreview: answer.slice(0, 180),
        confidence,
      });
      this.saveState();
    }

    return {
      answer,
      abstained,
      confidence,
      topScore: trace.topScore,
      citations,
      trace,
      logId,
    };
  }

  public recordFeedback(logId: string, feedback: MessageFeedback): IdkLogEntry | null {
    const entry = this.state.idkLogs.find((l) => l.id === logId);
    if (!entry) return null;
    entry.userFeedback = feedback;
    this.saveState();
    return entry;
  }

  public addGoldenQuestion(q: Omit<GoldenQuestion, 'id'>): GoldenQuestion {
    const item: GoldenQuestion = {
      ...q,
      id: `gq-${Date.now()}`,
    };
    this.state.goldenSet.push(item);
    this.saveState();
    return item;
  }

  public async seedGoldenQuestionsFromCorpus(): Promise<GoldenQuestion[]> {
    const ai = getAiClient();
    const sampleChunks = this.state.chunks.slice(0, 6);
    const context = sampleChunks
      .map((c) => `Source: ${c.sourceFile} (p.${c.page})\n${c.content}`)
      .join('\n\n---\n\n');

    const res = await withRetry(() =>
      ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Generate 2 diverse evaluation questions grounded in the chunks below (1 factual answerable question and 1 plausible-sounding out-of-scope question that MUST abstain). Return strict JSON.\n\nCorpus chunks:\n${context}`,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                question: { type: Type.STRING },
                expectedAnswer: { type: Type.STRING },
                expectedSources: { type: Type.ARRAY, items: { type: Type.STRING } },
                shouldAbstain: { type: Type.BOOLEAN },
                category: { type: Type.STRING },
              },
              required: ['question', 'expectedAnswer', 'expectedSources', 'shouldAbstain', 'category'],
            },
          },
        },
      })
    );

    const items = JSON.parse((res.text ?? '[]').trim()) as Array<Omit<GoldenQuestion, 'id'>>;
    const created: GoldenQuestion[] = [];
    for (const item of items) {
      created.push(this.addGoldenQuestion(item));
    }
    return created;
  }

  public async runEvaluation(): Promise<EvaluationSnapshot> {
    await this.ensureAllChunksEmbedded();
    const ai = getAiClient();
    const results: GoldenEvalResult[] = [];

    for (const gq of this.state.goldenSet) {
      const outcome = await this.answerQuestion(gq.question, false);
      const contextsText = outcome.citations.map((c) => `[${c.file}] ${c.content}`).join('\n\n');

      const judgeRes = await withRetry(() =>
        ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: `Evaluate this RAG output on four RAGAS metrics from 0.00 to 1.00.
Question: ${gq.question}
Expected Abstention: ${gq.shouldAbstain}
Actual Abstention: ${outcome.abstained}
Expected Ground-Truth Answer: ${gq.expectedAnswer}
Expected Sources: ${gq.expectedSources.join(', ') || 'None (unanswerable)'}
Actual Answer: ${outcome.answer}
Retrieved Contexts:
${contextsText || 'None (abstained at threshold gate)'}

Scoring guidance:
- If Expected Abstention is true AND Actual Abstention is true, score faithfulness=1.0, contextPrecision=1.0, contextRecall=1.0, answerRelevancy=1.0.
- If Expected Abstention is true AND Actual Abstention is false (hallucinated an answer), score faithfulness=0.0, answerRelevancy=0.0.
- If Expected Abstention is false AND Actual Abstention is true (false abstention), score contextRecall=0.0, answerRelevancy=0.0, faithfulness=1.0.
- Otherwise score each metric strictly from 0.00 to 1.00 based on factual entailment, ranking precision, ground-truth coverage, and directness.`,
          config: {
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                faithfulness: { type: Type.NUMBER },
                contextPrecision: { type: Type.NUMBER },
                contextRecall: { type: Type.NUMBER },
                answerRelevancy: { type: Type.NUMBER },
              },
              required: ['faithfulness', 'contextPrecision', 'contextRecall', 'answerRelevancy'],
            },
          },
        })
      );

      const scores = JSON.parse((judgeRes.text ?? '{}').trim()) as {
        faithfulness: number;
        contextPrecision: number;
        contextRecall: number;
        answerRelevancy: number;
      };

      const clamp = (n: number) => Math.max(0, Math.min(1, Number(n) || 0));
      const faithfulness = clamp(scores.faithfulness);
      const contextPrecision = clamp(scores.contextPrecision);
      const contextRecall = clamp(scores.contextRecall);
      const answerRelevancy = clamp(scores.answerRelevancy);

      const passed =
        gq.shouldAbstain === outcome.abstained &&
        (gq.shouldAbstain || (faithfulness >= 0.75 && answerRelevancy >= 0.7));

      results.push({
        questionId: gq.id,
        question: gq.question,
        expectedAbstain: gq.shouldAbstain,
        actualAbstain: outcome.abstained,
        topScore: outcome.topScore,
        answer: outcome.answer,
        citedFiles: Array.from(new Set(outcome.citations.map((c) => c.file))),
        faithfulness,
        contextPrecision,
        contextRecall,
        answerRelevancy,
        passed,
      });
    }

    const avg = (arr: number[]) =>
      arr.length ? Number((arr.reduce((s, v) => s + v, 0) / arr.length).toFixed(3)) : 0;

    const answerable = results.filter((r) => !r.expectedAbstain);
    const falseAbstentions = answerable.filter((r) => r.actualAbstain).length;
    const totalAbstentions = results.filter((r) => r.actualAbstain).length;

    const snapshot: EvaluationSnapshot = {
      runAt: new Date().toISOString(),
      goldenSetSize: results.length,
      faithfulness: avg(results.map((r) => r.faithfulness)),
      contextPrecision: avg(results.map((r) => r.contextPrecision)),
      contextRecall: avg(results.map((r) => r.contextRecall)),
      answerRelevancy: avg(results.map((r) => r.answerRelevancy)),
      idkRateGolden: results.length ? Number((totalAbstentions / results.length).toFixed(3)) : 0,
      falseAbstentionRate: answerable.length
        ? Number((falseAbstentions / answerable.length).toFixed(3))
        : 0,
      results,
    };

    this.state.lastEvaluation = snapshot;
    this.saveState();
    return snapshot;
  }
}

export const ragEngine = new RagEngine();
