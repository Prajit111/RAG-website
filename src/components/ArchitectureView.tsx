import React, { useState } from 'react';
import { Check, Copy } from 'lucide-react';

const PGVECTOR_SQL = `-- schema.sql (Production Postgres + pgvector)
CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE source_documents (
    id          SERIAL PRIMARY KEY,
    title       TEXT NOT NULL,
    source_url  TEXT,
    doc_type    TEXT,
    ingested_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE document_chunks (
    id            SERIAL PRIMARY KEY,
    document_id   INTEGER REFERENCES source_documents(id) ON DELETE CASCADE,
    chunk_index   INTEGER NOT NULL,
    content       TEXT NOT NULL,
    embedding     vector(1536),
    token_count   INTEGER,
    section_title TEXT,
    page_number   INTEGER,
    UNIQUE (document_id, chunk_index)
);

-- Vector index (HNSW for sub-10ms cosine queries)
CREATE INDEX ON document_chunks
USING hnsw (embedding vector_cosine_ops);`;

export const ArchitectureView: React.FC = () => {
  const [copied, setCopied] = useState(false);

  const handleCopySql = async () => {
    await navigator.clipboard.writeText(PGVECTOR_SQL);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="max-w-5xl mx-auto px-6 py-8 space-y-10">
      <div className="space-y-2 border-b border-slate-200 pb-6">
        <h1 className="font-display text-2xl font-semibold text-slate-900">
          Architecture &amp; Engineering Decisions
        </h1>
        <p className="text-sm text-slate-600 max-w-3xl leading-relaxed">
          Documented architectural rationale from <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">DECISIONS.md</code>{' '}
          explaining why Retrieval-Augmented Generation, structure-aware chunking, relevance-gate abstention, and dual-stage evaluation were chosen for messy real-world corpora.
        </p>
      </div>

      {/* Section 1: RAG vs Fine-Tuning */}
      <section className="space-y-4">
        <div className="space-y-1">
          <h2 className="font-display text-lg font-semibold text-slate-900">
            01. Why RAG Over Fine-Tuning
          </h2>
          <p className="text-sm text-slate-600">
            RAG is the right architecture when knowledge freshness, citation provenance, and abstention control dominate.
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                <th className="px-4 py-3 font-semibold">Dimension</th>
                <th className="px-4 py-3 font-semibold">RAG Pipeline</th>
                <th className="px-4 py-3 font-semibold">Fine-Tuning</th>
                <th className="px-4 py-3 font-semibold">Verdict</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-xs leading-relaxed">
              <tr>
                <td className="px-4 py-3 font-semibold text-slate-900">Knowledge freshness</td>
                <td className="px-4 py-3 text-slate-700">Re-index updated PDFs immediately</td>
                <td className="px-4 py-3 text-slate-600">Re-train weights; risk of forgetting</td>
                <td className="px-4 py-3 font-medium text-emerald-700">RAG wins</td>
              </tr>
              <tr>
                <td className="px-4 py-3 font-semibold text-slate-900">Provenance</td>
                <td className="px-4 py-3 text-slate-700">Every claim cites [Source N] &amp; page</td>
                <td className="px-4 py-3 text-slate-600">No native chunk attribution</td>
                <td className="px-4 py-3 font-medium text-emerald-700">RAG wins</td>
              </tr>
              <tr>
                <td className="px-4 py-3 font-semibold text-slate-900">Behavioral control</td>
                <td className="px-4 py-3 text-slate-700">System prompt + structured schema</td>
                <td className="px-4 py-3 text-slate-600">Parameter-level style consistency</td>
                <td className="px-4 py-3 font-medium text-slate-700">Hybrid optional</td>
              </tr>
              <tr>
                <td className="px-4 py-3 font-semibold text-slate-900">Cost profile</td>
                <td className="px-4 py-3 text-slate-700">Zero training setup; per-query tokens</td>
                <td className="px-4 py-3 text-slate-600">GPU training + dedicated hosting</td>
                <td className="px-4 py-3 font-medium text-emerald-700">RAG wins</td>
              </tr>
              <tr>
                <td className="px-4 py-3 font-semibold text-slate-900">Hallucination gate</td>
                <td className="px-4 py-3 text-slate-700">Threshold gate blocks missing topics</td>
                <td className="px-4 py-3 text-slate-600">Cannot reliably abstain on gaps</td>
                <td className="px-4 py-3 font-medium text-emerald-700">RAG wins</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      {/* Section 2: Chunking Strategy */}
      <section className="space-y-4">
        <div className="space-y-1">
          <h2 className="font-display text-lg font-semibold text-slate-900">
            02. Structure-Aware Chunking Strategy
          </h2>
          <p className="text-sm text-slate-600">
            Chunking is semi-permanent because modifying it requires re-embedding the corpus. Separators prioritize markdown headings and preserve tables as atomic units.
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                <th className="px-4 py-3 font-semibold">Messy Document Type</th>
                <th className="px-4 py-3 font-semibold">Chunking Policy</th>
                <th className="px-4 py-3 font-semibold">Engineering Rationale</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-xs leading-relaxed">
              <tr>
                <td className="px-4 py-3 font-semibold text-slate-900">Dense lecture slides</td>
                <td className="px-4 py-3 font-mono text-slate-700">400–600 chars · overlap 150</td>
                <td className="px-4 py-3 text-slate-600">Slides are fragmented; overlap preserves context across bullet boundaries.</td>
              </tr>
              <tr>
                <td className="px-4 py-3 font-semibold text-slate-900">Textbook chapters</td>
                <td className="px-4 py-3 font-mono text-slate-700">700–1000 chars · ## splits</td>
                <td className="px-4 py-3 text-slate-600">Section headings carry semantic anchor; splitting on ## keeps arguments intact.</td>
              </tr>
              <tr>
                <td className="px-4 py-3 font-semibold text-slate-900">Markdown / PDF tables</td>
                <td className="px-4 py-3 font-mono text-slate-700">1 table = 1 atomic chunk</td>
                <td className="px-4 py-3 text-slate-600">Tables lose column-header meaning if split mid-row.</td>
              </tr>
              <tr>
                <td className="px-4 py-3 font-semibold text-slate-900">OCR noise fragments</td>
                <td className="px-4 py-3 font-mono text-slate-700">MIN_CHUNK_CHARS = 80</td>
                <td className="px-4 py-3 text-slate-600">Discards stray page footers and short extraction artifacts.</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      {/* Section 3: Threshold Calibration & Vector DB */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <h2 className="font-display text-base font-semibold text-slate-900">
            03. Threshold Gate &amp; IDK Targets
          </h2>
          <dl className="divide-y divide-slate-100 text-xs">
            <div className="py-2.5 flex items-center justify-between gap-4">
              <dt className="font-mono text-slate-700">SIMILARITY_THRESHOLD</dt>
              <dd className="font-mono tabular-nums font-semibold text-slate-900">0.72 default</dd>
            </div>
            <div className="py-2.5 flex items-center justify-between gap-4">
              <dt className="font-mono text-slate-700">TOP_K_RETRIEVE → TOP_K_FINAL</dt>
              <dd className="font-mono tabular-nums font-semibold text-slate-900">12 → 5 chunks</dd>
            </div>
            <div className="py-2.5 flex items-center justify-between gap-4">
              <dt className="text-slate-700">Healthy IDK rate band</dt>
              <dd className="font-mono tabular-nums font-semibold text-emerald-700">8% – 15%</dd>
            </div>
            <div className="py-2.5 flex items-center justify-between gap-4">
              <dt className="text-slate-700">False-abstention ceiling</dt>
              <dd className="font-mono tabular-nums font-semibold text-slate-900">&lt; 5%</dd>
            </div>
            <div className="py-2.5 flex items-center justify-between gap-4">
              <dt className="text-slate-700">RAGAS Faithfulness target</dt>
              <dd className="font-mono tabular-nums font-semibold text-slate-900">&ge; 0.85</dd>
            </div>
          </dl>
          <p className="text-xs text-slate-600 leading-relaxed">
            If false abstention exceeds 5% on answerable golden questions, calibrate the threshold down to{' '}
            <code className="font-mono bg-slate-100 px-1 rounded">0.68</code>. If unsupported claims appear, raise to{' '}
            <code className="font-mono bg-slate-100 px-1 rounded">0.76</code>.
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between gap-4">
            <h2 className="font-display text-base font-semibold text-slate-900">
              04. Chroma Prototype → pgvector Schema
            </h2>
            <button
              type="button"
              onClick={handleCopySql}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? 'Copied' : 'Copy SQL'}</span>
            </button>
          </div>
          <pre className="bg-slate-900 text-slate-100 rounded-lg p-3.5 text-[11px] font-mono overflow-x-auto leading-relaxed">
            {PGVECTOR_SQL}
          </pre>
        </div>
      </section>

      {/* Section 4: Phased Implementation */}
      <section className="space-y-4">
        <h2 className="font-display text-lg font-semibold text-slate-900">
          05. Phased Implementation Plan
        </h2>
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <th className="px-4 py-3 font-semibold">Phase</th>
                <th className="px-4 py-3 font-semibold">Deliverable</th>
                <th className="px-4 py-3 font-semibold">Exit Criterion</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-slate-700">
              <tr>
                <td className="px-4 py-2.5 font-semibold text-slate-900 whitespace-nowrap">0. Data audit</td>
                <td className="px-4 py-2.5">File types, OCR requirements, table density inventory</td>
                <td className="px-4 py-2.5">Loaders &amp; cleaners selected per format</td>
              </tr>
              <tr>
                <td className="px-4 py-2.5 font-semibold text-slate-900 whitespace-nowrap">1. Ingestion &amp; chunking</td>
                <td className="px-4 py-2.5">De-hyphenation, header stripping, atomic tables</td>
                <td className="px-4 py-2.5">Plausible chunks retrieved for 10 sample queries</td>
              </tr>
              <tr>
                <td className="px-4 py-2.5 font-semibold text-slate-900 whitespace-nowrap">2. Retrieval &amp; fallback</td>
                <td className="px-4 py-2.5">Stage-2 rerank + 0.72 threshold gate + IDK log</td>
                <td className="px-4 py-2.5">IDK rate &gt; 80% on unanswerable challenge split</td>
              </tr>
              <tr>
                <td className="px-4 py-2.5 font-semibold text-slate-900 whitespace-nowrap">3. Grounded generation</td>
                <td className="px-4 py-2.5">Strict prompt with interactive [Source N] badges</td>
                <td className="px-4 py-2.5">Every factual claim linked to a verifiable chunk</td>
              </tr>
              <tr>
                <td className="px-4 py-2.5 font-semibold text-slate-900 whitespace-nowrap">4. Evaluation loop</td>
                <td className="px-4 py-2.5">Golden set + RAGAS scorecard + feedback capture</td>
                <td className="px-4 py-2.5">Faithfulness &ge; 0.85 and false-abstention &lt; 5%</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
