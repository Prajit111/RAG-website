import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Database,
  FileText,
  RotateCcw,
  SlidersHorizontal,
  Table as TableIcon,
  Trash2,
  Upload,
} from 'lucide-react';
import type { DocCategory, PublicChunk, RagSettings, SourceDocument } from '../types/rag';

interface CorpusViewProps {
  documents: SourceDocument[];
  chunks: PublicChunk[];
  settings: RagSettings;
  embeddedChunks: number;
  isBusy: boolean;
  errorMsg: string | null;
  focusIngestionCounter: number;
  onIngestDocument: (payload: {
    title: string;
    fileName: string;
    fileType: string;
    docCategory: DocCategory;
    rawText?: string;
    pdfBase64?: string;
  }) => Promise<void>;
  onDeleteDocument: (docId: string) => Promise<void>;
  onUpdateSettings: (partial: Partial<RagSettings>) => Promise<void>;
  onIndexEmbeddings: () => Promise<void>;
  onResetCorpus: () => Promise<void>;
  onClearError: () => void;
}

const SAMPLE_MESSY_TEXT = `CS 324 // LAB 05 HANDOUT
CONFIDENTIAL
PAGE 1

## Retrieval-Augmented Genera-
tion Error Taxonomy

In messy production PDFs, three distinct failure modes domi-
nate retrieval errors:
- Broken hyphenated tokens across column wraps prevent exact subword match-
ing during lexical fallback.
- Running uppercase headers contaminate chunk embeddings when left uncleaned.

PAGE 2
CS 324 // LAB 05 HANDOUT

## Recommended Chunking Guardrails

| Artifact Class | Cleaning Rule | Chunking Impact |
|---|---|---|
| Soft Line Hyphens | Regex join across lowercase wrap | Restores full domain terms |
| Running Headers | Strip uppercase short header lines | Prevents false topic similarity |
| Markdown Tables | Extract whole table block | Preserves row-to-column mapping |`;

export const CorpusView: React.FC<CorpusViewProps> = ({
  documents,
  chunks,
  settings,
  embeddedChunks,
  isBusy,
  errorMsg,
  focusIngestionCounter,
  onIngestDocument,
  onDeleteDocument,
  onUpdateSettings,
  onIndexEmbeddings,
  onResetCorpus,
  onClearError,
}) => {
  const [selectedDocId, setSelectedDocId] = useState<string>(documents[0]?.id ?? '');
  const [inspectorTab, setInspectorTab] = useState<'chunks' | 'cleaned' | 'raw'>('chunks');

  // Ingestion form state
  const [title, setTitle] = useState('');
  const [fileName, setFileName] = useState('');
  const [docCategory, setDocCategory] = useState<DocCategory>('notes');
  const [rawText, setRawText] = useState('');
  const [pdfFile, setPdfFile] = useState<{ name: string; base64: string } | null>(null);

  // Settings draft state
  const [chunkSize, setChunkSize] = useState(settings.chunkSize);
  const [chunkOverlap, setChunkOverlap] = useState(settings.chunkOverlap);
  const [minChunkChars, setMinChunkChars] = useState(settings.minChunkChars);
  const [topKFinal, setTopKFinal] = useState(settings.topKFinal);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const titleInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setChunkSize(settings.chunkSize);
    setChunkOverlap(settings.chunkOverlap);
    setMinChunkChars(settings.minChunkChars);
    setTopKFinal(settings.topKFinal);
  }, [settings]);

  useEffect(() => {
    if (focusIngestionCounter > 0) {
      titleInputRef.current?.focus();
    }
  }, [focusIngestionCounter]);

  const selectedDoc = documents.find((d) => d.id === selectedDocId) ?? documents[0] ?? null;
  const selectedChunks = selectedDoc
    ? chunks.filter((c) => c.documentId === selectedDoc.id)
    : [];

  const totalTableChunks = chunks.filter((c) => c.contentType === 'table').length;

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    if (!title) {
      setTitle(file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' '));
    }

    if (file.name.toLowerCase().endsWith('.pdf')) {
      const reader = new FileReader();
      reader.onload = () => {
        const result = String(reader.result ?? '');
        const base64 = result.split(',')[1] ?? '';
        setPdfFile({ name: file.name, base64 });
        setRawText('');
      };
      reader.readAsDataURL(file);
    } else {
      const text = await file.text();
      setPdfFile(null);
      setRawText(text);
    }
  };

  const handleSubmitIngest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pdfFile && !rawText.trim()) return;

    const resolvedName =
      fileName.trim() || (pdfFile ? pdfFile.name : `${(title || 'course_note').replace(/\s+/g, '_')}.md`);
    const resolvedType = pdfFile
      ? '.pdf'
      : resolvedName.includes('.')
        ? `.${resolvedName.split('.').pop()}`
        : '.md';

    await onIngestDocument({
      title: title.trim() || resolvedName,
      fileName: resolvedName,
      fileType: resolvedType,
      docCategory,
      rawText: pdfFile ? undefined : rawText,
      pdfBase64: pdfFile?.base64,
    });

    setTitle('');
    setFileName('');
    setRawText('');
    setPdfFile(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleApplyChunkConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    await onUpdateSettings({
      chunkSize,
      chunkOverlap,
      minChunkChars,
      topKFinal,
    });
  };

  return (
    <div className="max-w-6xl mx-auto px-6 py-8 space-y-8">
      {/* Header & Summary KPIs */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-6">
        <div className="space-y-1.5">
          <h1 className="font-display text-2xl font-semibold text-slate-900">
            Corpus &amp; Ingestion Pipeline
          </h1>
          <p className="text-sm text-slate-600 max-w-2xl">
            Upload messy PDFs, Markdown notes, or raw OCR dumps. Documents pass through de-hyphenation,
            header removal, and table-preserving structure chunking before embedding with{' '}
            <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">gemini-embedding-2</code>.
          </p>
        </div>
        <div className="flex items-center gap-3">
          {embeddedChunks < chunks.length && (
            <button
              type="button"
              onClick={onIndexEmbeddings}
              disabled={isBusy}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium bg-blue-700 hover:bg-blue-800 text-white rounded-lg cursor-pointer disabled:opacity-50 whitespace-nowrap"
            >
              <Database className="w-3.5 h-3.5" />
              <span>Embed {chunks.length - embeddedChunks} Pending Chunks</span>
            </button>
          )}
          <button
            type="button"
            onClick={onResetCorpus}
            disabled={isBusy}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer disabled:opacity-50 whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset Starter Corpus</span>
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="bg-red-50 border border-red-200 rounded-xl px-4 py-3 flex items-center justify-between gap-4 text-xs text-red-800">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 text-red-700" />
            <span>{errorMsg}</span>
          </div>
          <button
            type="button"
            onClick={onClearError}
            className="font-medium text-red-700 hover:text-red-900 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* 4-column Corpus KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 bg-white border border-slate-200 rounded-xl divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
        <div className="p-4 space-y-1">
          <div className="text-xs text-slate-500">Indexed Documents</div>
          <div className="font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {documents.length}
          </div>
        </div>
        <div className="p-4 space-y-1">
          <div className="text-xs text-slate-500">Total Retrievable Chunks</div>
          <div className="font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {chunks.length}
          </div>
        </div>
        <div className="p-4 space-y-1">
          <div className="text-xs text-slate-500">Atomic Table Chunks</div>
          <div className="font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {totalTableChunks}
          </div>
        </div>
        <div className="p-4 space-y-1">
          <div className="text-xs text-slate-500">Vector Index Coverage</div>
          <div className="font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {embeddedChunks}/{chunks.length}
          </div>
        </div>
      </div>

      {/* Ingestion Form + Chunking Parameters */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Ingest New Document */}
        <form
          onSubmit={handleSubmitIngest}
          className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 space-y-4"
        >
          <div className="flex items-center justify-between gap-4">
            <h2 className="font-display text-base font-semibold text-slate-900">
              Ingest New Document
            </h2>
            <button
              type="button"
              onClick={() => {
                setTitle('Lab 05: Messy PDF Error Taxonomy');
                setFileName('Lab05_Error_Taxonomy.pdf');
                setDocCategory('notes');
                setPdfFile(null);
                setRawText(SAMPLE_MESSY_TEXT);
              }}
              className="text-xs font-medium text-blue-700 hover:text-blue-800 cursor-pointer"
            >
              Load sample messy OCR text
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2 space-y-1">
              <label className="block text-xs font-medium text-slate-700">Document Title</label>
              <input
                ref={titleInputRef}
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Lecture 09: Retrieval & Reranking"
                className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-blue-600"
              />
            </div>
            <div className="space-y-1">
              <label className="block text-xs font-medium text-slate-700">Category</label>
              <select
                value={docCategory}
                onChange={(e) => setDocCategory(e.target.value as DocCategory)}
                className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-blue-600"
              >
                <option value="syllabus">Syllabus</option>
                <option value="lecture_slides">Lecture Slides</option>
                <option value="textbook">Textbook</option>
                <option value="rubric">Project Rubric</option>
                <option value="notes">Course Notes</option>
              </select>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-700">
              Upload PDF / Markdown / TXT — or paste raw messy text below
            </label>
            <div className="flex flex-wrap items-center gap-3">
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,.txt,.md,.csv"
                onChange={handleFileChange}
                className="text-xs text-slate-600 file:mr-3 file:py-1.5 file:px-3 file:rounded-md file:border file:border-slate-200 file:text-xs file:font-medium file:bg-slate-50 file:text-slate-700 hover:file:bg-slate-100 cursor-pointer"
              />
              {pdfFile && (
                <span className="text-xs text-emerald-700 font-medium">
                  PDF ready for multimodal extraction ({pdfFile.name})
                </span>
              )}
            </div>
          </div>

          {!pdfFile && (
            <textarea
              rows={5}
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              placeholder="Paste raw text with PAGE N markers, broken hyphenations, uppercase headers, or Markdown tables..."
              className="w-full bg-slate-50 border border-slate-200 rounded-lg p-3 font-mono text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-blue-600"
            />
          )}

          <div className="flex items-center justify-between pt-1">
            <span className="text-xs text-slate-500">
              Runs cleaning, chunking, and <code className="font-mono">gemini-embedding-2</code> indexing.
            </span>
            <button
              type="submit"
              disabled={isBusy || (!pdfFile && !rawText.trim())}
              className="inline-flex items-center gap-2 px-4 py-2 bg-blue-700 hover:bg-blue-800 text-white text-xs font-medium rounded-lg cursor-pointer disabled:opacity-50 whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>{isBusy ? 'Ingesting...' : 'Clean, Chunk & Index'}</span>
            </button>
          </div>
        </form>

        {/* Chunking & Retrieval Hyperparameters */}
        <form
          onSubmit={handleApplyChunkConfig}
          className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4"
        >
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="w-4 h-4 text-slate-600" />
            <h2 className="font-display text-base font-semibold text-slate-900">
              Chunking &amp; Retrieval Config
            </h2>
          </div>

          <div className="grid grid-cols-2 gap-3 text-xs">
            <div className="space-y-1">
              <label className="block font-mono text-slate-600">CHUNK_SIZE (chars)</label>
              <input
                type="number"
                min={200}
                max={2000}
                step={50}
                value={chunkSize}
                onChange={(e) => setChunkSize(Number(e.target.value))}
                className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 font-mono tabular-nums text-slate-900"
              />
            </div>
            <div className="space-y-1">
              <label className="block font-mono text-slate-600">CHUNK_OVERLAP</label>
              <input
                type="number"
                min={0}
                max={500}
                step={20}
                value={chunkOverlap}
                onChange={(e) => setChunkOverlap(Number(e.target.value))}
                className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 font-mono tabular-nums text-slate-900"
              />
            </div>
            <div className="space-y-1">
              <label className="block font-mono text-slate-600">MIN_CHUNK_CHARS</label>
              <input
                type="number"
                min={20}
                max={300}
                step={10}
                value={minChunkChars}
                onChange={(e) => setMinChunkChars(Number(e.target.value))}
                className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 font-mono tabular-nums text-slate-900"
              />
            </div>
            <div className="space-y-1">
              <label className="block font-mono text-slate-600">TOP_K_FINAL</label>
              <input
                type="number"
                min={1}
                max={10}
                step={1}
                value={topKFinal}
                onChange={(e) => setTopKFinal(Number(e.target.value))}
                className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 font-mono tabular-nums text-slate-900"
              />
            </div>
          </div>

          <p className="text-xs text-slate-500 leading-relaxed">
            Changing chunk parameters re-splits all documents cleanly and marks chunks for re-embedding on the next query or index step.
          </p>

          <button
            type="submit"
            disabled={isBusy}
            className="w-full py-2 px-4 bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium rounded-lg cursor-pointer disabled:opacity-50"
          >
            Apply &amp; Re-chunk Corpus
          </button>
        </form>
      </div>

      {/* Document Inspector: Left List + Right Cleaning Diff & Chunk Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Document List */}
        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
          <div className="px-4 py-3 border-b border-slate-200 bg-slate-50">
            <h2 className="text-xs font-semibold text-slate-800">
              Source Documents ({documents.length})
            </h2>
          </div>
          <div className="divide-y divide-slate-200">
            {documents.map((doc) => {
              const active = selectedDoc?.id === doc.id;
              return (
                <div
                  key={doc.id}
                  className={`p-4 flex items-start justify-between gap-3 transition-colors ${
                    active ? 'bg-blue-50/40' : 'hover:bg-slate-50'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setSelectedDocId(doc.id)}
                    className="text-left min-w-0 flex-1 cursor-pointer space-y-1"
                  >
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                      <FileText className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                      <span className="truncate">{doc.fileName}</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 tabular-nums">
                      <span>{doc.docCategory.replace('_', ' ')}</span>
                      <span aria-hidden="true">·</span>
                      <span>{doc.pageCount}p</span>
                      <span aria-hidden="true">·</span>
                      <span>{doc.chunkCount} chunks</span>
                      <span aria-hidden="true">·</span>
                      <span className={doc.embedded ? 'text-emerald-700 font-medium' : 'text-amber-700'}>
                        {doc.embedded ? 'Indexed' : 'Pending embed'}
                      </span>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteDocument(doc.id)}
                    title="Remove document"
                    aria-label={`Remove ${doc.fileName}`}
                    className="p-1.5 text-slate-400 hover:text-red-700 rounded cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        </div>

        {/* Selected Document Cleaning Diff & Chunks */}
        <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
          {selectedDoc ? (
            <>
              <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">{selectedDoc.title}</h3>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mt-0.5 tabular-nums">
                    <span>{selectedDoc.cleaningStats.dehyphenatedCount} de-hyphenated</span>
                    <span aria-hidden="true">·</span>
                    <span>{selectedDoc.cleaningStats.removedHeadersCount} headers stripped</span>
                    <span aria-hidden="true">·</span>
                    <span>{selectedDoc.cleaningStats.tablesExtractedCount} tables preserved</span>
                  </div>
                </div>

                {/* Segmented View Switcher */}
                <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                  {(
                    [
                      ['chunks', `Chunks (${selectedChunks.length})`],
                      ['cleaned', 'Cleaned Text'],
                      ['raw', 'Raw Input'],
                    ] as const
                  ).map(([tabKey, label]) => (
                    <button
                      key={tabKey}
                      type="button"
                      onClick={() => setInspectorTab(tabKey)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                        inspectorTab === tabKey
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="p-5 max-h-[540px] overflow-y-auto space-y-3">
                {inspectorTab === 'chunks' &&
                  selectedChunks.map((chunk) => (
                    <div
                      key={chunk.id}
                      className="border border-slate-200 rounded-lg p-3.5 space-y-2 bg-slate-50/40"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="flex items-center gap-2 font-medium text-slate-800">
                          <span className="font-mono text-blue-700">#{chunk.chunkIndex}</span>
                          <span>{chunk.sectionGuess}</span>
                        </div>
                        <div className="flex items-center gap-2 text-[11px] text-slate-500 font-mono tabular-nums">
                          {chunk.contentType === 'table' && (
                            <span className="inline-flex items-center gap-1 text-slate-700 font-sans font-medium">
                              <TableIcon className="w-3 h-3" />
                              Table
                            </span>
                          )}
                          <span>p.{chunk.page}</span>
                          <span aria-hidden="true">·</span>
                          <span>~{chunk.tokenCount} tok</span>
                        </div>
                      </div>
                      <pre className="whitespace-pre-wrap font-mono text-[11.5px] text-slate-700 leading-relaxed">
                        {chunk.content}
                      </pre>
                    </div>
                  ))}

                {inspectorTab === 'cleaned' && (
                  <pre className="whitespace-pre-wrap font-mono text-xs text-slate-700 leading-relaxed bg-slate-50 p-4 rounded-lg border border-slate-200">
                    {selectedDoc.cleanedText}
                  </pre>
                )}

                {inspectorTab === 'raw' && (
                  <pre className="whitespace-pre-wrap font-mono text-xs text-slate-600 leading-relaxed bg-slate-50 p-4 rounded-lg border border-slate-200">
                    {selectedDoc.rawText}
                  </pre>
                )}
              </div>
            </>
          ) : (
            <div className="p-8 text-center text-sm text-slate-500">No documents in corpus.</div>
          )}
        </div>
      </div>
    </div>
  );
};
