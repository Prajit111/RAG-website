import React, { useState } from 'react';
import { AlertCircle, CheckCircle2, Play, Plus, Sparkles, XCircle } from 'lucide-react';
import type { EvaluationSnapshot, GoldenQuestion, IdkLogEntry } from '../types/rag';

interface EvaluationViewProps {
  idkLogs: IdkLogEntry[];
  idkRate: number;
  totalQueries: number;
  goldenSet: GoldenQuestion[];
  lastEvaluation: EvaluationSnapshot | null;
  isEvaluating: boolean;
  errorMsg: string | null;
  onRunEvaluation: () => Promise<void>;
  onSeedGoldenQuestions: () => Promise<void>;
  onAddGoldenQuestion: (q: Omit<GoldenQuestion, 'id'>) => Promise<void>;
  onClearError: () => void;
}

export const EvaluationView: React.FC<EvaluationViewProps> = ({
  idkLogs,
  idkRate,
  totalQueries,
  goldenSet,
  lastEvaluation,
  isEvaluating,
  errorMsg,
  onRunEvaluation,
  onSeedGoldenQuestions,
  onAddGoldenQuestion,
  onClearError,
}) => {
  const [logFilter, setLogFilter] = useState<'all' | 'abstained' | 'answered' | 'flagged'>('all');
  const [showAddForm, setShowAddForm] = useState(false);
  const [newQuestion, setNewQuestion] = useState('');
  const [newExpectedAnswer, setNewExpectedAnswer] = useState('');
  const [newExpectedSources, setNewExpectedSources] = useState('');
  const [newShouldAbstain, setNewShouldAbstain] = useState(false);
  const [newCategory, setNewCategory] = useState('Custom');

  const filteredLogs = idkLogs.filter((entry) => {
    if (logFilter === 'abstained') return entry.abstained;
    if (logFilter === 'answered') return !entry.abstained;
    if (logFilter === 'flagged') return entry.userFeedback?.vote === 'down';
    return true;
  });

  const handleAddGolden = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newQuestion.trim()) return;
    await onAddGoldenQuestion({
      question: newQuestion.trim(),
      expectedAnswer:
        newExpectedAnswer.trim() ||
        (newShouldAbstain ? "I don't know based on the available course materials." : ''),
      expectedSources: newExpectedSources
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      shouldAbstain: newShouldAbstain,
      category: newCategory.trim() || 'Custom',
    });
    setNewQuestion('');
    setNewExpectedAnswer('');
    setNewExpectedSources('');
    setNewShouldAbstain(false);
    setShowAddForm(false);
  };

  const idkPct = totalQueries > 0 ? idkRate * 100 : 0;
  const idkHealthLabel =
    totalQueries === 0
      ? 'No queries logged yet'
      : idkPct < 5
        ? 'Gate loose (monitor risk)'
        : idkPct <= 20
          ? 'Within target band (8–15%)'
          : 'Gate strict (check recall)';

  return (
    <div className="max-w-6xl mx-auto px-6 py-8 space-y-8">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-6">
        <div className="space-y-1.5">
          <h1 className="font-display text-2xl font-semibold text-slate-900">
            Evaluation &amp; &ldquo;I Don&apos;t Know&rdquo; Tracker
          </h1>
          <p className="text-sm text-slate-600 max-w-2xl">
            Monitor live abstention rates across user queries and benchmark the retrieval + generation
            pipeline against the golden evaluation set using RAGAS-style metrics.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={onSeedGoldenQuestions}
            disabled={isEvaluating}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 rounded-lg cursor-pointer disabled:opacity-50 whitespace-nowrap"
          >
            <Sparkles className="w-3.5 h-3.5 text-slate-500" />
            <span>Bootstrap 2 Golden Qs</span>
          </button>
          <button
            type="button"
            onClick={onRunEvaluation}
            disabled={isEvaluating}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium bg-blue-700 hover:bg-blue-800 text-white rounded-lg cursor-pointer disabled:opacity-50 whitespace-nowrap"
          >
            <Play className="w-3.5 h-3.5" />
            <span>
              {isEvaluating
                ? `Evaluating ${goldenSet.length} questions...`
                : `Run Golden Evaluation (${goldenSet.length})`}
            </span>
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

      {/* 4-Column Evaluation & IDK KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 bg-white border border-slate-200 rounded-xl divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
        <div className="p-5 space-y-1">
          <div className="text-xs text-slate-500">Live IDK Abstention Rate</div>
          <div className="font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {totalQueries > 0 ? `${idkPct.toFixed(1)}%` : '—'}
          </div>
          <div className="text-xs text-slate-600">{idkHealthLabel}</div>
        </div>

        <div className="p-5 space-y-1">
          <div className="text-xs text-slate-500">RAGAS Faithfulness</div>
          <div className="font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {lastEvaluation ? lastEvaluation.faithfulness.toFixed(2) : '—'}
          </div>
          <div className="text-xs text-slate-600">
            {lastEvaluation
              ? lastEvaluation.faithfulness >= 0.85
                ? 'Meets target (>= 0.85)'
                : 'Below 0.85 target'
              : 'Run evaluation to score'}
          </div>
        </div>

        <div className="p-5 space-y-1">
          <div className="text-xs text-slate-500">Context Precision / Recall</div>
          <div className="font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {lastEvaluation
              ? `${lastEvaluation.contextPrecision.toFixed(2)} / ${lastEvaluation.contextRecall.toFixed(2)}`
              : '—'}
          </div>
          <div className="text-xs text-slate-600">
            {lastEvaluation
              ? `Answer relevancy ${lastEvaluation.answerRelevancy.toFixed(2)}`
              : 'Retrieval ranking & coverage'}
          </div>
        </div>

        <div className="p-5 space-y-1">
          <div className="text-xs text-slate-500">Golden False-Abstention</div>
          <div className="font-mono text-2xl font-semibold text-slate-900 tabular-nums">
            {lastEvaluation ? `${(lastEvaluation.falseAbstentionRate * 100).toFixed(1)}%` : '—'}
          </div>
          <div className="text-xs text-slate-600">
            {lastEvaluation
              ? `Golden IDK rate ${(lastEvaluation.idkRateGolden * 100).toFixed(1)}%`
              : 'Target < 5% on answerables'}
          </div>
        </div>
      </div>

      {/* Golden Set & Latest Evaluation Scorecard */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              Golden Evaluation Set ({goldenSet.length} questions)
            </h2>
            <p className="text-xs text-slate-500">
              {lastEvaluation
                ? `Last benchmarked ${new Date(lastEvaluation.runAt).toLocaleString()}`
                : 'Includes table lookups, OCR de-hyphenation tests, and deliberate out-of-scope abstention traps.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowAddForm((v) => !v)}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-700 hover:text-blue-800 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{showAddForm ? 'Cancel' : 'Add Golden Question'}</span>
          </button>
        </div>

        {showAddForm && (
          <form
            onSubmit={handleAddGolden}
            className="p-5 bg-slate-50 border-b border-slate-200 space-y-3 text-xs"
          >
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div className="md:col-span-2 space-y-1">
                <label className="block font-medium text-slate-700">Question</label>
                <input
                  type="text"
                  required
                  value={newQuestion}
                  onChange={(e) => setNewQuestion(e.target.value)}
                  placeholder="Enter benchmark question..."
                  className="w-full bg-white border border-slate-200 rounded-lg px-3 py-2 text-slate-900"
                />
              </div>
              <div className="space-y-1">
                <label className="block font-medium text-slate-700">Category</label>
                <input
                  type="text"
                  value={newCategory}
                  onChange={(e) => setNewCategory(e.target.value)}
                  placeholder="e.g., Table Extraction"
                  className="w-full bg-white border border-slate-200 rounded-lg px-3 py-2 text-slate-900"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="block font-medium text-slate-700">Expected Ground-Truth Answer</label>
                <input
                  type="text"
                  value={newExpectedAnswer}
                  onChange={(e) => setNewExpectedAnswer(e.target.value)}
                  placeholder="Leave blank if expecting abstention..."
                  className="w-full bg-white border border-slate-200 rounded-lg px-3 py-2 text-slate-900"
                />
              </div>
              <div className="space-y-1">
                <label className="block font-medium text-slate-700">Expected Source Files (comma-separated)</label>
                <input
                  type="text"
                  value={newExpectedSources}
                  onChange={(e) => setNewExpectedSources(e.target.value)}
                  placeholder="CS324_Syllabus_Fall2026.pdf"
                  className="w-full bg-white border border-slate-200 rounded-lg px-3 py-2 text-slate-900"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <label className="inline-flex items-center gap-2 text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={newShouldAbstain}
                  onChange={(e) => setNewShouldAbstain(e.target.checked)}
                  className="accent-blue-700"
                />
                <span>Out-of-scope question (system SHOULD abstain)</span>
              </label>
              <button
                type="submit"
                className="px-4 py-2 bg-slate-900 text-white font-medium rounded-lg hover:bg-slate-800 cursor-pointer"
              >
                Save to Golden Set
              </button>
            </div>
          </form>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <th className="px-4 py-3 font-semibold">Question &amp; Category</th>
                <th className="px-4 py-3 font-semibold">Expected</th>
                <th className="px-4 py-3 font-semibold text-right">Top Score</th>
                <th className="px-4 py-3 font-semibold text-right">Faithfulness</th>
                <th className="px-4 py-3 font-semibold text-right">Precision</th>
                <th className="px-4 py-3 font-semibold text-right">Recall</th>
                <th className="px-4 py-3 font-semibold">Result</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {goldenSet.map((gq) => {
                const res = lastEvaluation?.results.find((r) => r.questionId === gq.id);
                return (
                  <tr key={gq.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 max-w-md">
                      <div className="font-medium text-slate-900">{gq.question}</div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        {gq.category}
                        {gq.expectedSources.length > 0 && (
                          <>
                            <span className="mx-1.5" aria-hidden="true">·</span>
                            <span>{gq.expectedSources.join(', ')}</span>
                          </>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-slate-600">
                      {gq.shouldAbstain ? 'Abstain (IDK)' : 'Grounded Answer'}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700">
                      {res ? res.topScore.toFixed(2) : '—'}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700">
                      {res ? res.faithfulness.toFixed(2) : '—'}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700">
                      {res ? res.contextPrecision.toFixed(2) : '—'}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700">
                      {res ? res.contextRecall.toFixed(2) : '—'}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      {!res ? (
                        <span className="text-slate-400">Pending</span>
                      ) : res.passed ? (
                        <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Pass
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-red-700 font-medium">
                          <XCircle className="w-3.5 h-3.5" />
                          Fail ({res.actualAbstain ? 'False IDK' : 'Low score'})
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Live Query & IDK Audit Log */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900">
              Live Query &amp; IDK Audit Log ({idkLogs.length})
            </h2>
            <p className="text-xs text-slate-500">
              Every query routed through the threshold gate, with abstention decisions and user flags.
            </p>
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(
              [
                ['all', 'All'],
                ['abstained', 'Abstained'],
                ['answered', 'Answered'],
                ['flagged', 'Flagged'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setLogFilter(key)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer transition-colors whitespace-nowrap ${
                  logFilter === key
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {filteredLogs.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            No matching query logs yet. Ask questions in the Assistant tab to populate real gate telemetry.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <th className="px-4 py-3 font-semibold">Question</th>
                  <th className="px-4 py-3 font-semibold text-right">Top Score</th>
                  <th className="px-4 py-3 font-semibold text-right">Gate</th>
                  <th className="px-4 py-3 font-semibold">Decision</th>
                  <th className="px-4 py-3 font-semibold">Feedback</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 max-w-md">
                      <div className="font-medium text-slate-900">{log.question}</div>
                      <div className="text-[11px] text-slate-500 truncate mt-0.5">
                        {log.answerPreview}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-800">
                      {log.topScore.toFixed(2)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-500">
                      {log.thresholdUsed.toFixed(2)}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      {log.abstained ? (
                        <span className="text-slate-700 font-medium">Abstained ({log.gateReason})</span>
                      ) : (
                        <span className="text-emerald-700 font-medium">Answered ({log.confidence})</span>
                      )}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-slate-600">
                      {log.userFeedback ? (
                        <span
                          className={
                            log.userFeedback.vote === 'up'
                              ? 'text-emerald-700 font-medium'
                              : 'text-red-700 font-medium'
                          }
                        >
                          {log.userFeedback.vote === 'up'
                            ? 'Helpful'
                            : `Flagged: ${log.userFeedback.category ?? 'issue'}`}
                        </span>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
