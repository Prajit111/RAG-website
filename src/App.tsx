import React, { useCallback, useEffect, useState } from 'react';
import type {
  ChatMessage,
  DocCategory,
  EvaluationSnapshot,
  FeedbackCategory,
  GoldenQuestion,
  IdkLogEntry,
  PublicChunk,
  RagSettings,
  SourceDocument,
} from './types/rag';
import { AssistantView } from './components/AssistantView';
import { CorpusView } from './components/CorpusView';
import { EvaluationView } from './components/EvaluationView';
import { ArchitectureView } from './components/ArchitectureView';

type ActiveTab = 'assistant' | 'corpus' | 'evaluation' | 'architecture';

interface ServerPublicState {
  settings: RagSettings;
  documents: SourceDocument[];
  chunks: PublicChunk[];
  idkLogs: IdkLogEntry[];
  idkRate: number;
  totalQueries: number;
  embeddedChunks: number;
  totalChunks: number;
  goldenSet: GoldenQuestion[];
  lastEvaluation: EvaluationSnapshot | null;
}

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('assistant');
  const [serverState, setServerState] = useState<ServerPublicState | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [isQuerying, setIsQuerying] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [isEvaluating, setIsEvaluating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [focusIngestionCounter, setFocusIngestionCounter] = useState(0);

  const loadState = useCallback(async () => {
    try {
      const res = await fetch('/api/state');
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load workspace state');
      setServerState(data as ServerPublicState);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to connect to server');
    }
  }, []);

  useEffect(() => {
    loadState();
  }, [loadState]);

  const handleSendQuestion = async (question: string) => {
    const userMsg: ChatMessage = {
      id: `user-${Date.now()}`,
      role: 'user',
      content: question,
      timestamp: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, userMsg]);
    setIsQuerying(true);
    setErrorMsg(null);

    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Query failed');
      }

      const assistantMsg: ChatMessage = {
        id: `asst-${Date.now()}`,
        role: 'assistant',
        content: data.answer,
        timestamp: new Date().toISOString(),
        abstained: data.abstained,
        confidence: data.confidence,
        topScore: data.topScore,
        citations: data.citations,
        trace: data.trace,
        logId: data.logId,
      };
      setMessages((prev) => [...prev, assistantMsg]);
      if (data.state) setServerState(data.state);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to generate answer');
    } finally {
      setIsQuerying(false);
    }
  };

  const handleUpdateSettings = async (partial: Partial<RagSettings>) => {
    setIsBusy(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(partial),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Settings update failed');
      if (data.state) setServerState(data.state);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Settings update failed');
    } finally {
      setIsBusy(false);
    }
  };

  const handleIndexEmbeddings = async () => {
    setIsBusy(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/corpus/index', { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Embedding indexing failed');
      setServerState(data);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Embedding indexing failed');
    } finally {
      setIsBusy(false);
    }
  };

  const handleIngestDocument = async (payload: {
    title: string;
    fileName: string;
    fileType: string;
    docCategory: DocCategory;
    rawText?: string;
    pdfBase64?: string;
  }) => {
    setIsBusy(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/ingest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Document ingestion failed');
      if (data.state) setServerState(data.state);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Document ingestion failed');
    } finally {
      setIsBusy(false);
    }
  };

  const handleDeleteDocument = async (docId: string) => {
    setIsBusy(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/corpus/${encodeURIComponent(docId)}`, { method: 'DELETE' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Delete failed');
      if (data.state) setServerState(data.state);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Delete failed');
    } finally {
      setIsBusy(false);
    }
  };

  const handleResetCorpus = async () => {
    setIsBusy(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/corpus/reset', { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Reset failed');
      if (data.state) setServerState(data.state);
      setMessages([]);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Reset failed');
    } finally {
      setIsBusy(false);
    }
  };

  const handleFeedback = async (logId: string, vote: 'up' | 'down', category?: FeedbackCategory) => {
    setMessages((prev) =>
      prev.map((m) => (m.logId === logId ? { ...m, feedback: { vote, category } } : m))
    );
    try {
      const res = await fetch('/api/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ logId, feedback: { vote, category } }),
      });
      const data = await res.json();
      if (res.ok && data.state) setServerState(data.state);
    } catch (err) {
      console.error('Feedback sync error:', err);
    }
  };

  const handleRunEvaluation = async () => {
    setIsEvaluating(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/evaluate/run', { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Evaluation failed');
      if (data.state) setServerState(data.state);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Evaluation failed');
    } finally {
      setIsEvaluating(false);
    }
  };

  const handleSeedGoldenQuestions = async () => {
    setIsEvaluating(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/evaluate/seed', { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Golden seeding failed');
      if (data.state) setServerState(data.state);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Golden seeding failed');
    } finally {
      setIsEvaluating(false);
    }
  };

  const handleAddGoldenQuestion = async (q: Omit<GoldenQuestion, 'id'>) => {
    setErrorMsg(null);
    try {
      const res = await fetch('/api/evaluate/golden', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(q),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to add golden question');
      if (data.state) setServerState(data.state);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to add golden question');
    }
  };

  const navItems: Array<{ id: ActiveTab; label: string }> = [
    { id: 'assistant', label: 'Assistant' },
    { id: 'corpus', label: 'Corpus & Ingestion' },
    { id: 'evaluation', label: 'Evaluation & IDK' },
    { id: 'architecture', label: 'Architecture' },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="bg-white border-b border-slate-200 px-6 h-16 flex items-center justify-between gap-8 shrink-0">
        {/* Zone 1: Single-line brand wordmark */}
        <button
          type="button"
          onClick={() => setActiveTab('assistant')}
          className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
        >
          CourseLens
        </button>

        {/* Zone 2: 4 concise single-line text links */}
        <nav className="flex items-center gap-6 overflow-x-auto">
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`py-2 text-sm font-medium whitespace-nowrap shrink-0 border-b-2 transition-colors cursor-pointer ${
                  active
                    ? 'border-blue-700 text-slate-900'
                    : 'border-transparent text-slate-600 hover:text-slate-900'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: 1 primary action button */}
        <div className="shrink-0">
          <button
            type="button"
            onClick={() => {
              setActiveTab('corpus');
              setFocusIngestionCounter((c) => c + 1);
            }}
            className="px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Ingest Document
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 min-h-0">
        {!serverState ? (
          <div className="max-w-3xl mx-auto p-12 text-center text-sm text-slate-500">
            Loading workspace...
          </div>
        ) : activeTab === 'assistant' ? (
          <AssistantView
            messages={messages}
            settings={serverState.settings}
            totalDocuments={serverState.documents.length}
            totalChunks={serverState.totalChunks}
            embeddedChunks={serverState.embeddedChunks}
            idkRate={serverState.idkRate}
            totalQueries={serverState.totalQueries}
            isQuerying={isQuerying}
            isIndexing={isBusy}
            errorMsg={errorMsg}
            onSendQuestion={handleSendQuestion}
            onUpdateThreshold={(threshold) => handleUpdateSettings({ similarityThreshold: threshold })}
            onFeedback={handleFeedback}
            onIndexEmbeddings={handleIndexEmbeddings}
            onClearError={() => setErrorMsg(null)}
          />
        ) : activeTab === 'corpus' ? (
          <CorpusView
            documents={serverState.documents}
            chunks={serverState.chunks}
            settings={serverState.settings}
            embeddedChunks={serverState.embeddedChunks}
            isBusy={isBusy}
            errorMsg={errorMsg}
            focusIngestionCounter={focusIngestionCounter}
            onIngestDocument={handleIngestDocument}
            onDeleteDocument={handleDeleteDocument}
            onUpdateSettings={handleUpdateSettings}
            onIndexEmbeddings={handleIndexEmbeddings}
            onResetCorpus={handleResetCorpus}
            onClearError={() => setErrorMsg(null)}
          />
        ) : activeTab === 'evaluation' ? (
          <EvaluationView
            idkLogs={serverState.idkLogs}
            idkRate={serverState.idkRate}
            totalQueries={serverState.totalQueries}
            goldenSet={serverState.goldenSet}
            lastEvaluation={serverState.lastEvaluation}
            isEvaluating={isEvaluating}
            errorMsg={errorMsg}
            onRunEvaluation={handleRunEvaluation}
            onSeedGoldenQuestions={handleSeedGoldenQuestions}
            onAddGoldenQuestion={handleAddGoldenQuestion}
            onClearError={() => setErrorMsg(null)}
          />
        ) : (
          <ArchitectureView />
        )}
      </main>
    </div>
  );
}
