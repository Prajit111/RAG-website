import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ChevronDown,
  ChevronRight,
  Database,
  FileText,
  Send,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Table as TableIcon,
  ThumbsDown,
  ThumbsUp,
} from 'lucide-react';
import type {
  ChatMessage,
  FeedbackCategory,
  RagSettings,
  RetrievedCandidate,
} from '../types/rag';
import { MarkdownText } from './MarkdownText';

interface AssistantViewProps {
  messages: ChatMessage[];
  settings: RagSettings;
  totalDocuments: number;
  totalChunks: number;
  embeddedChunks: number;
  idkRate: number;
  totalQueries: number;
  isQuerying: boolean;
  isIndexing: boolean;
  errorMsg: string | null;
  onSendQuestion: (question: string) => Promise<void>;
  onUpdateThreshold: (threshold: number) => Promise<void>;
  onFeedback: (logId: string, vote: 'up' | 'down', category?: FeedbackCategory) => Promise<void>;
  onIndexEmbeddings: () => Promise<void>;
  onClearError: () => void;
}

const ANSWERABLE_PROMPTS = [
  'What are the grading weights for all four components in CS 324?',
  'Why does AdamW decouple weight decay from adaptive gradient scaling?',
  'How much KV-cache memory does GQA save compared to MHA?',
  'When is the Final Project due and what is the late submission policy?',
];

const UNANSWERABLE_PROMPTS = [
  'What is the annual cost of a campus parking permit for Fall 2026?',
  'Which Rust compiler version is required for the kernel optimization lab?',
];

function ConfidenceLabel({
  confidence,
  topScore,
  threshold,
}: {
  confidence?: 'high' | 'medium' | 'abstained';
  topScore?: number;
  threshold: number;
}) {
  if (!confidence) return null;
  const scoreText = typeof topScore === 'number' ? topScore.toFixed(2) : '—';

  if (confidence === 'high') {
    return (
      <div className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
        <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
        <span>High Confidence</span>
        <span className="text-slate-400" aria-hidden="true">·</span>
        <span className="font-mono tabular-nums text-slate-600">Top score {scoreText}</span>
      </div>
    );
  }

  if (confidence === 'medium') {
    return (
      <div className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700">
        <AlertCircle className="w-3.5 h-3.5 shrink-0" />
        <span>Medium Confidence</span>
        <span className="text-slate-400" aria-hidden="true">·</span>
        <span className="font-mono tabular-nums text-slate-600">Top score {scoreText}</span>
      </div>
    );
  }

  return (
    <div className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700">
      <ShieldAlert className="w-3.5 h-3.5 shrink-0 text-slate-600" />
      <span>Abstained at Gate</span>
      <span className="text-slate-400" aria-hidden="true">·</span>
      <span className="font-mono tabular-nums text-slate-600">
        Top {scoreText} &lt; {threshold.toFixed(2)}
      </span>
    </div>
  );
}

export const AssistantView: React.FC<AssistantViewProps> = ({
  messages,
  settings,
  totalDocuments,
  totalChunks,
  embeddedChunks,
  idkRate,
  totalQueries,
  isQuerying,
  isIndexing,
  errorMsg,
  onSendQuestion,
  onUpdateThreshold,
  onFeedback,
  onIndexEmbeddings,
  onClearError,
}) => {
  const [input, setInput] = useState('');
  const [thresholdDraft, setThresholdDraft] = useState(settings.similarityThreshold);
  const [inspectedMessageId, setInspectedMessageId] = useState<string | null>(null);
  const [activeCitationIdx, setActiveCitationIdx] = useState<number | null>(null);
  const [expandedChunks, setExpandedChunks] = useState<Record<string, boolean>>({});
  const [expandedTraces, setExpandedTraces] = useState<Record<string, boolean>>({});
  const [feedbackOpenFor, setFeedbackOpenFor] = useState<string | null>(null);

  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const sourceRefs = useRef<Record<number, HTMLDivElement | null>>({});

  useEffect(() => {
    setThresholdDraft(settings.similarityThreshold);
  }, [settings.similarityThreshold]);

  useEffect(() => {
    const latestAssistant = [...messages].reverse().find((m) => m.role === 'assistant');
    if (latestAssistant) {
      setInspectedMessageId(latestAssistant.id);
      setActiveCitationIdx(null);
    }
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  const inspectedMessage =
    messages.find((m) => m.id === inspectedMessageId) ??
    [...messages].reverse().find((m) => m.role === 'assistant') ??
    null;

  const handleSelectCitation = (messageId: string, sourceIndex: number) => {
    setInspectedMessageId(messageId);
    setActiveCitationIdx(sourceIndex);
    setExpandedChunks((prev) => {
      const targetMsg = messages.find((m) => m.id === messageId);
      const cite = targetMsg?.citations?.find((c) => c.sourceIndex === sourceIndex);
      if (!cite) return prev;
      return { ...prev, [cite.chunkId]: true };
    });
    setTimeout(() => {
      sourceRefs.current[sourceIndex]?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 50);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || isQuerying) return;
    setInput('');
    await onSendQuestion(trimmed);
  };

  const toggleChunkExpand = (chunkId: string) => {
    setExpandedChunks((prev) => ({ ...prev, [chunkId]: !prev[chunkId] }));
  };

  const toggleTrace = (messageId: string) => {
    setExpandedTraces((prev) => ({ ...prev, [messageId]: !prev[messageId] }));
  };

  const unembeddedCount = Math.max(0, totalChunks - embeddedChunks);

  return (
    <div className="flex flex-col h-[calc(100vh-65px)]">
      {/* Workspace Toolbar */}
      <div className="bg-white border-b border-slate-200 px-6 py-2.5 flex flex-wrap items-center justify-between gap-4 shrink-0">
        <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
          <span className="font-medium text-slate-900">CS 324 Course Corpus</span>
          <span className="text-slate-300" aria-hidden="true">·</span>
          <span className="tabular-nums">{totalDocuments} documents</span>
          <span className="text-slate-300" aria-hidden="true">·</span>
          <span className="tabular-nums">{totalChunks} chunks</span>
          <span className="text-slate-300" aria-hidden="true">·</span>
          <span className="tabular-nums">
            IDK Rate{' '}
            <strong className="font-mono text-slate-900">
              {totalQueries > 0 ? `${(idkRate * 100).toFixed(1)}%` : '0.0%'}
            </strong>{' '}
            ({totalQueries} queries)
          </span>
          {unembeddedCount > 0 && (
            <>
              <span className="text-slate-300" aria-hidden="true">·</span>
              <button
                type="button"
                onClick={onIndexEmbeddings}
                disabled={isIndexing}
                className="inline-flex items-center gap-1.5 text-blue-700 hover:text-blue-800 font-medium cursor-pointer disabled:opacity-50"
              >
                <Database className="w-3.5 h-3.5" />
                <span>{isIndexing ? 'Embedding chunks...' : `Pre-embed ${unembeddedCount} chunks`}</span>
              </button>
            </>
          )}
        </div>

        <div className="flex items-center gap-3">
          <label
            htmlFor="threshold-slider"
            className="flex items-center gap-2 text-xs text-slate-600 whitespace-nowrap"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-slate-500" />
            <span>Relevance Gate</span>
            <span className="font-mono tabular-nums font-semibold text-slate-900 w-9 text-right">
              {thresholdDraft.toFixed(2)}
            </span>
          </label>
          <input
            id="threshold-slider"
            type="range"
            min={0.45}
            max={0.9}
            step={0.01}
            value={thresholdDraft}
            onChange={(e) => setThresholdDraft(parseFloat(e.target.value))}
            onMouseUp={() => {
              if (thresholdDraft !== settings.similarityThreshold) {
                onUpdateThreshold(thresholdDraft);
              }
            }}
            onTouchEnd={() => {
              if (thresholdDraft !== settings.similarityThreshold) {
                onUpdateThreshold(thresholdDraft);
              }
            }}
            onKeyUp={() => {
              if (thresholdDraft !== settings.similarityThreshold) {
                onUpdateThreshold(thresholdDraft);
              }
            }}
            className="w-28 accent-blue-700 cursor-pointer"
          />
          {Math.abs(thresholdDraft - settings.similarityThreshold) > 0.001 && (
            <button
              type="button"
              onClick={() => onUpdateThreshold(thresholdDraft)}
              className="px-2.5 py-1 text-xs font-medium bg-slate-900 text-white rounded-md hover:bg-slate-800 cursor-pointer whitespace-nowrap"
            >
              Apply
            </button>
          )}
        </div>
      </div>

      {errorMsg && (
        <div className="bg-red-50 border-b border-red-200 px-6 py-2.5 flex items-center justify-between gap-4 text-xs text-red-800 shrink-0">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 text-red-700" />
            <span>{errorMsg}</span>
          </div>
          <button
            type="button"
            onClick={onClearError}
            className="text-red-700 hover:text-red-900 font-medium cursor-pointer whitespace-nowrap"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Split Workspace: 2/3 Chat + 1/3 Always-Visible Source Panel */}
      <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 min-h-0">
        {/* Chat Column */}
        <div className="lg:col-span-8 flex flex-col min-h-0 bg-slate-50 border-r border-slate-200">
          <div className="flex-1 overflow-y-auto px-6 py-6 space-y-6">
            {messages.length === 0 ? (
              <div className="max-w-3xl mx-auto pt-4 space-y-8">
                <div className="space-y-2">
                  <h1 className="font-display text-2xl font-semibold text-slate-900 tracking-tight">
                    Course Materials Assistant
                  </h1>
                  <p className="text-sm text-slate-600 leading-relaxed max-w-2xl">
                    Every answer is grounded strictly in retrieved course chunks with interactive inline citations. When retrieval confidence falls below the{' '}
                    <span className="font-mono text-slate-900 font-medium tabular-nums">
                      {settings.similarityThreshold.toFixed(2)}
                    </span>{' '}
                    relevance gate, the assistant abstains rather than guessing.
                  </p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                    <div className="flex items-center justify-between">
                      <h2 className="text-sm font-semibold text-slate-900">
                        Grounded Course Queries
                      </h2>
                      <span className="text-xs text-slate-500">Tables &amp; Scanned Notes</span>
                    </div>
                    <div className="space-y-2">
                      {ANSWERABLE_PROMPTS.map((q) => (
                        <button
                          key={q}
                          type="button"
                          onClick={() => onSendQuestion(q)}
                          disabled={isQuerying}
                          className="w-full text-left px-3.5 py-2.5 text-xs text-slate-700 bg-slate-50 hover:bg-blue-50/60 hover:text-blue-900 border border-slate-200/80 hover:border-blue-200 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                        >
                          {q}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                    <div className="flex items-center justify-between">
                      <h2 className="text-sm font-semibold text-slate-900">
                        Test Abstention Gate
                      </h2>
                      <span className="text-xs text-slate-500">Expect &ldquo;I don&apos;t know&rdquo;</span>
                    </div>
                    <div className="space-y-2">
                      {UNANSWERABLE_PROMPTS.map((q) => (
                        <button
                          key={q}
                          type="button"
                          onClick={() => onSendQuestion(q)}
                          disabled={isQuerying}
                          className="w-full text-left px-3.5 py-2.5 text-xs text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200/80 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                        >
                          {q}
                        </button>
                      ))}
                    </div>
                    <p className="text-xs text-slate-500 leading-relaxed pt-1">
                      Out-of-scope questions are intercepted before generation and logged in the IDK Tracker.
                    </p>
                  </div>
                </div>
              </div>
            ) : (
              <div className="max-w-3xl mx-auto space-y-6">
                {messages.map((msg) => {
                  if (msg.role === 'user') {
                    return (
                      <div key={msg.id} className="flex justify-end">
                        <div className="max-w-[82%] bg-slate-900 text-white rounded-xl px-4 py-3 text-sm leading-relaxed">
                          {msg.content}
                        </div>
                      </div>
                    );
                  }

                  const isInspected = inspectedMessage?.id === msg.id;
                  const traceOpen = Boolean(expandedTraces[msg.id]);

                  return (
                    <div
                      key={msg.id}
                      className={`bg-white border rounded-xl p-5 space-y-4 transition-colors ${
                        isInspected ? 'border-slate-300' : 'border-slate-200'
                      }`}
                    >
                      {/* Top row: Confidence & Inspect toggle */}
                      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
                        <ConfidenceLabel
                          confidence={msg.confidence}
                          topScore={msg.topScore}
                          threshold={msg.trace?.thresholdUsed ?? settings.similarityThreshold}
                        />
                        <div className="flex items-center gap-3 text-xs text-slate-500">
                          {msg.citations && msg.citations.length > 0 && (
                            <button
                              type="button"
                              onClick={() => {
                                setInspectedMessageId(msg.id);
                                setActiveCitationIdx(null);
                              }}
                              className={`cursor-pointer font-medium transition-colors ${
                                isInspected
                                  ? 'text-blue-700'
                                  : 'text-slate-600 hover:text-slate-900'
                              }`}
                            >
                              {isInspected
                                ? `Inspecting ${msg.citations.length} sources`
                                : `Inspect ${msg.citations.length} sources`}
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Answer Body or Abstention Card */}
                      {msg.abstained ? (
                        <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-2">
                          <p className="text-sm font-medium text-slate-900">{msg.content}</p>
                          <p className="text-xs text-slate-600 leading-relaxed">
                            Gate decision: <span className="font-mono">{msg.trace?.reason}</span>. Try
                            rephrasing your question, inspecting dropped candidates in the pipeline trace, or
                            ingesting additional course PDFs.
                          </p>
                        </div>
                      ) : (
                        <MarkdownText
                          text={msg.content}
                          onSelectCitation={(idx) => handleSelectCitation(msg.id, idx)}
                          activeCitationIndex={isInspected ? activeCitationIdx : null}
                        />
                      )}

                      {/* Inline Sources Summary Row */}
                      {msg.citations && msg.citations.length > 0 && (
                        <div className="pt-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-500">
                          <span className="font-medium text-slate-700">Citations:</span>
                          {msg.citations.map((cite) => (
                            <button
                              key={cite.chunkId}
                              type="button"
                              onClick={() => handleSelectCitation(msg.id, cite.sourceIndex)}
                              className="inline-flex items-center gap-1 hover:text-blue-700 cursor-pointer transition-colors"
                            >
                              <span className="font-mono text-blue-700 font-medium">
                                [{cite.sourceIndex}]
                              </span>
                              <span className="truncate max-w-[180px]">{cite.file}</span>
                              <span className="text-slate-400">p.{cite.page}</span>
                            </button>
                          ))}
                        </div>
                      )}

                      {/* Footer: Pipeline Trace & Feedback Capture */}
                      <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
                        {msg.trace ? (
                          <button
                            type="button"
                            onClick={() => toggleTrace(msg.id)}
                            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                          >
                            {traceOpen ? (
                              <ChevronDown className="w-3.5 h-3.5" />
                            ) : (
                              <ChevronRight className="w-3.5 h-3.5" />
                            )}
                            <span>Pipeline Trace</span>
                            <span className="text-slate-400" aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums text-slate-500">
                              {msg.trace.totalCandidates} recalled · {msg.trace.passedThresholdCount} passed ·{' '}
                              {msg.trace.embeddingLatencyMs +
                                msg.trace.retrievalLatencyMs +
                                msg.trace.generationLatencyMs}
                              ms
                            </span>
                          </button>
                        ) : (
                          <span />
                        )}

                        {msg.logId && (
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setFeedbackOpenFor(null);
                                onFeedback(msg.logId!, 'up');
                              }}
                              aria-label="Mark answer helpful"
                              className={`p-1.5 rounded-md border text-xs cursor-pointer transition-colors ${
                                msg.feedback?.vote === 'up'
                                  ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                                  : 'border-slate-200 text-slate-500 hover:text-slate-900 hover:bg-slate-50'
                              }`}
                            >
                              <ThumbsUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setFeedbackOpenFor((curr) => (curr === msg.id ? null : msg.id))
                              }
                              aria-label="Flag answer issue"
                              className={`p-1.5 rounded-md border text-xs cursor-pointer transition-colors ${
                                msg.feedback?.vote === 'down'
                                  ? 'bg-red-50 border-red-200 text-red-700'
                                  : 'border-slate-200 text-slate-500 hover:text-slate-900 hover:bg-slate-50'
                              }`}
                            >
                              <ThumbsDown className="w-3.5 h-3.5" />
                            </button>
                            {msg.feedback?.category && (
                              <span className="text-xs text-red-700 font-medium">
                                Flagged: {msg.feedback.category.replace('_', ' ')}
                              </span>
                            )}
                          </div>
                        )}
                      </div>

                      {/* Feedback Diagnosis Strip */}
                      {feedbackOpenFor === msg.id && msg.logId && (
                        <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                          <span className="text-slate-700 font-medium">
                            What went wrong? (Logged for golden-set tuning)
                          </span>
                          <div className="flex flex-wrap items-center gap-1.5">
                            {(
                              [
                                ['hallucination', 'Hallucination'],
                                ['irrelevant_source', 'Irrelevant source'],
                                ['retrieval_miss', 'Retrieval miss'],
                                ['false_abstention', 'False abstention'],
                              ] as Array<[FeedbackCategory, string]>
                            ).map(([cat, label]) => (
                              <button
                                key={cat}
                                type="button"
                                onClick={() => {
                                  onFeedback(msg.logId!, 'down', cat);
                                  setFeedbackOpenFor(null);
                                }}
                                className="px-2.5 py-1 bg-white border border-slate-200 hover:border-slate-400 rounded-md text-slate-700 cursor-pointer whitespace-nowrap"
                              >
                                {label}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Pipeline Trace Table */}
                      {traceOpen && msg.trace && (
                        <div className="border-t border-slate-200 pt-3 space-y-2">
                          <div className="flex flex-wrap items-center gap-4 text-[11px] font-mono tabular-nums text-slate-500">
                            <span>Embed: {msg.trace.embeddingLatencyMs}ms</span>
                            <span>Rerank &amp; Gate: {msg.trace.retrievalLatencyMs}ms</span>
                            <span>Generate: {msg.trace.generationLatencyMs}ms</span>
                            <span>Gate: &ge; {msg.trace.thresholdUsed.toFixed(2)}</span>
                          </div>
                          <div className="overflow-x-auto border border-slate-200 rounded-lg">
                            <table className="w-full text-left border-collapse text-xs">
                              <thead>
                                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                                  <th className="px-3 py-2 font-medium">Chunk Source</th>
                                  <th className="px-3 py-2 font-medium text-right">Cosine</th>
                                  <th className="px-3 py-2 font-medium text-right">Rerank</th>
                                  <th className="px-3 py-2 font-medium text-right">Combined</th>
                                  <th className="px-3 py-2 font-medium">Gate Status</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-200 bg-white">
                                {msg.trace.candidates.map((cand: RetrievedCandidate) => (
                                  <tr key={cand.chunk.id} className="hover:bg-slate-50/70">
                                    <td className="px-3 py-2">
                                      <div className="font-medium text-slate-800 truncate max-w-[230px]">
                                        {cand.chunk.sourceFile} · p.{cand.chunk.page}
                                      </div>
                                      {cand.rationale && (
                                        <div className="text-[11px] text-slate-500 truncate max-w-[260px]">
                                          {cand.rationale}
                                        </div>
                                      )}
                                    </td>
                                    <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-600">
                                      {cand.cosineScore.toFixed(2)}
                                    </td>
                                    <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-600">
                                      {cand.rerankScore.toFixed(2)}
                                    </td>
                                    <td className="px-3 py-2 text-right font-mono tabular-nums font-semibold text-slate-900">
                                      {cand.combinedScore.toFixed(2)}
                                    </td>
                                    <td className="px-3 py-2 whitespace-nowrap">
                                      {cand.selected ? (
                                        <span className="text-emerald-700 font-medium">Selected</span>
                                      ) : cand.passedGate ? (
                                        <span className="text-slate-600">Passed (outside top-K)</span>
                                      ) : (
                                        <span className="text-slate-400">Dropped (&lt; gate)</span>
                                      )}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
                {isQuerying && (
                  <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                    <div className="h-3.5 w-48 bg-slate-100 rounded animate-pulse" />
                    <div className="h-3 w-full bg-slate-100 rounded animate-pulse" />
                    <div className="h-3 w-4/5 bg-slate-100 rounded animate-pulse" />
                  </div>
                )}
                <div ref={chatEndRef} />
              </div>
            )}
          </div>

          {/* Chat Input Bar */}
          <form
            onSubmit={handleSubmit}
            className="bg-white border-t border-slate-200 px-6 py-3.5 shrink-0"
          >
            <div className="max-w-3xl mx-auto flex items-center gap-3">
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Ask a question grounded in CS 324 course materials..."
                disabled={isQuerying}
                className="flex-1 bg-slate-50 border border-slate-200 rounded-lg px-4 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600 disabled:opacity-50"
              />
              <button
                type="submit"
                disabled={isQuerying || !input.trim()}
                className="inline-flex items-center gap-2 px-4 py-2.5 bg-blue-700 hover:bg-blue-800 text-white text-sm font-medium rounded-lg transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
              >
                <Send className="w-4 h-4" />
                <span>{isQuerying ? 'Searching...' : 'Ask'}</span>
              </button>
            </div>
          </form>
        </div>

        {/* Always-Visible Source Panel */}
        <aside className="lg:col-span-4 bg-white flex flex-col min-h-0">
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between shrink-0">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Source Panel</h2>
              <p className="text-xs text-slate-500">
                {inspectedMessage?.citations?.length
                  ? `${inspectedMessage.citations.length} chunks sent to generator`
                  : 'Retrieved chunks appear here for verification'}
              </p>
            </div>
            {activeCitationIdx !== null && (
              <button
                type="button"
                onClick={() => setActiveCitationIdx(null)}
                className="text-xs text-blue-700 hover:text-blue-800 font-medium cursor-pointer"
              >
                Clear highlight
              </button>
            )}
          </div>

          <div className="flex-1 overflow-y-auto p-5 space-y-4">
            {!inspectedMessage ? (
              <div className="border border-dashed border-slate-200 rounded-xl p-6 text-center space-y-2">
                <FileText className="w-6 h-6 text-slate-400 mx-auto" />
                <p className="text-sm font-medium text-slate-700">No active inspection yet</p>
                <p className="text-xs text-slate-500 leading-relaxed">
                  Ask a question or choose a prompt on the left. Every retrieved chunk, similarity score,
                  and full table context will display here.
                </p>
              </div>
            ) : inspectedMessage.abstained &&
              (!inspectedMessage.citations || inspectedMessage.citations.length === 0) ? (
              <div className="space-y-4">
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-1.5">
                  <p className="text-xs font-semibold text-slate-900">
                    Zero chunks cleared the threshold gate
                  </p>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Showing the highest-scoring rejected Stage-1 candidates so you can verify why the
                    assistant abstained.
                  </p>
                </div>
                {inspectedMessage.trace?.candidates.slice(0, 4).map((cand) => (
                  <div
                    key={cand.chunk.id}
                    className="border border-slate-200 rounded-xl p-4 space-y-2 bg-white"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-medium text-slate-800 truncate">
                        {cand.chunk.sourceFile} · p.{cand.chunk.page}
                      </span>
                      <span className="font-mono tabular-nums text-slate-500 shrink-0">
                        Score {cand.combinedScore.toFixed(2)} (dropped)
                      </span>
                    </div>
                    {cand.rationale && (
                      <p className="text-xs text-slate-600">{cand.rationale}</p>
                    )}
                    <p className="text-xs text-slate-500 font-mono leading-relaxed line-clamp-4">
                      {cand.chunk.content}
                    </p>
                  </div>
                ))}
              </div>
            ) : (
              inspectedMessage.citations?.map((cite) => {
                const isHighlighted = activeCitationIdx === cite.sourceIndex;
                const isExpanded = Boolean(expandedChunks[cite.chunkId]) || isHighlighted;

                return (
                  <div
                    key={cite.chunkId}
                    ref={(el) => {
                      sourceRefs.current[cite.sourceIndex] = el;
                    }}
                    className={`border rounded-xl p-4 space-y-2.5 transition-colors ${
                      isHighlighted
                        ? 'border-blue-600 bg-blue-50/30 ring-2 ring-blue-600/15'
                        : 'border-slate-200 bg-white'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                          <span className="font-mono text-blue-700">[{cite.sourceIndex}]</span>
                          <span className="truncate">{cite.file}</span>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 mt-0.5">
                          <span>Page {cite.page}</span>
                          <span aria-hidden="true">·</span>
                          <span className="truncate max-w-[160px]">{cite.section}</span>
                          {cite.contentType === 'table' && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="inline-flex items-center gap-1 text-slate-700 font-medium">
                                <TableIcon className="w-3 h-3" />
                                Table Chunk
                              </span>
                            </>
                          )}
                        </div>
                      </div>
                      <span className="font-mono tabular-nums text-xs font-semibold text-slate-900 shrink-0">
                        {cite.score.toFixed(2)}
                      </span>
                    </div>

                    <div className="flex items-center gap-3 text-[11px] font-mono tabular-nums text-slate-500">
                      <span>Cosine {cite.cosineScore.toFixed(2)}</span>
                      <span>Rerank {cite.rerankScore.toFixed(2)}</span>
                    </div>

                    {isExpanded ? (
                      <div className="pt-2 border-t border-slate-100">
                        {cite.contentType === 'table' ? (
                          <MarkdownText text={cite.content} />
                        ) : (
                          <pre className="whitespace-pre-wrap font-sans text-xs text-slate-700 leading-relaxed">
                            {cite.content}
                          </pre>
                        )}
                      </div>
                    ) : (
                      <p className="text-xs text-slate-600 leading-relaxed line-clamp-3">
                        {cite.content}
                      </p>
                    )}

                    <button
                      type="button"
                      onClick={() => toggleChunkExpand(cite.chunkId)}
                      className="text-xs font-medium text-blue-700 hover:text-blue-800 cursor-pointer"
                    >
                      {isExpanded ? 'Collapse context' : 'View full chunk context'}
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </aside>
      </div>
    </div>
  );
};
