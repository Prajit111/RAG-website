export type DocCategory = 'syllabus' | 'lecture_slides' | 'textbook' | 'rubric' | 'notes';

export interface RagSettings {
  chunkSize: number;
  chunkOverlap: number;
  minChunkChars: number;
  topKRetrieve: number;
  topKFinal: number;
  similarityThreshold: number;
  rerankScoreThreshold: number;
}

export interface CleaningStats {
  dehyphenatedCount: number;
  removedHeadersCount: number;
  collapsedSpacesCount: number;
  tablesExtractedCount: number;
}

export interface SourceDocument {
  id: string;
  title: string;
  fileName: string;
  fileType: string;
  docCategory: DocCategory;
  rawText: string;
  cleanedText: string;
  cleaningStats: CleaningStats;
  pageCount: number;
  chunkCount: number;
  ingestedAt: string;
  embedded: boolean;
}

export interface DocumentChunk {
  id: string;
  documentId: string;
  sourceFile: string;
  chunkIndex: number;
  page: number;
  sectionGuess: string;
  contentType: 'prose' | 'table';
  content: string;
  tokenCount: number;
  embedding?: number[];
}

export type PublicChunk = Omit<DocumentChunk, 'embedding'>;

export interface RetrievedCandidate {
  chunk: PublicChunk;
  cosineScore: number;
  lexicalScore: number;
  rerankScore: number;
  combinedScore: number;
  passedGate: boolean;
  selected: boolean;
  rationale?: string;
}

export interface QueryTrace {
  query: string;
  embeddingLatencyMs: number;
  retrievalLatencyMs: number;
  generationLatencyMs: number;
  totalCandidates: number;
  passedThresholdCount: number;
  topScore: number;
  thresholdUsed: number;
  shouldAbstain: boolean;
  reason: string;
  candidates: RetrievedCandidate[];
}

export interface CitationItem {
  sourceIndex: number;
  chunkId: string;
  file: string;
  page: number;
  section: string;
  contentType: 'prose' | 'table';
  score: number;
  cosineScore: number;
  rerankScore: number;
  content: string;
}

export type FeedbackCategory =
  | 'hallucination'
  | 'irrelevant_source'
  | 'retrieval_miss'
  | 'false_abstention';

export interface MessageFeedback {
  vote: 'up' | 'down';
  category?: FeedbackCategory;
  note?: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  abstained?: boolean;
  confidence?: 'high' | 'medium' | 'abstained';
  topScore?: number;
  citations?: CitationItem[];
  trace?: QueryTrace;
  feedback?: MessageFeedback;
  logId?: string;
}

export interface IdkLogEntry {
  id: string;
  timestamp: string;
  question: string;
  abstained: boolean;
  topScore: number;
  thresholdUsed: number;
  gateReason: string;
  answerPreview: string;
  confidence: 'high' | 'medium' | 'abstained';
  userFeedback?: MessageFeedback;
}

export interface GoldenQuestion {
  id: string;
  question: string;
  expectedAnswer: string;
  expectedSources: string[];
  shouldAbstain: boolean;
  category: string;
}

export interface GoldenEvalResult {
  questionId: string;
  question: string;
  expectedAbstain: boolean;
  actualAbstain: boolean;
  topScore: number;
  answer: string;
  citedFiles: string[];
  faithfulness: number;
  contextPrecision: number;
  contextRecall: number;
  answerRelevancy: number;
  passed: boolean;
}

export interface EvaluationSnapshot {
  runAt: string;
  goldenSetSize: number;
  faithfulness: number;
  contextPrecision: number;
  contextRecall: number;
  answerRelevancy: number;
  idkRateGolden: number;
  falseAbstentionRate: number;
  results: GoldenEvalResult[];
}
