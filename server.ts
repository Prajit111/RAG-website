import 'dotenv/config';
import express from 'express';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { ragEngine } from './server/ragEngine.ts';
import type { DocCategory, MessageFeedback, RagSettings } from './src/types/rag.ts';

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '25mb' }));

  app.get('/api/state', (_req, res) => {
    try {
      res.json(ragEngine.getPublicState());
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load state' });
    }
  });

  app.post('/api/corpus/index', async (_req, res) => {
    try {
      await ragEngine.ensureAllChunksEmbedded();
      res.json(ragEngine.getPublicState());
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Indexing failed' });
    }
  });

  app.post('/api/settings', async (req, res) => {
    try {
      const partial = req.body as Partial<RagSettings>;
      const result = await ragEngine.updateSettings(partial);
      res.json({ ...result, state: ragEngine.getPublicState() });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Settings update failed' });
    }
  });

  app.post('/api/ingest', async (req, res) => {
    try {
      const body = req.body as {
        title: string;
        fileName: string;
        fileType: string;
        docCategory: DocCategory;
        rawText?: string;
        pdfBase64?: string;
      };
      const doc = await ragEngine.ingestDocument(body);
      res.json({ document: doc, state: ragEngine.getPublicState() });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Document ingestion failed' });
    }
  });

  app.delete('/api/corpus/:docId', (req, res) => {
    try {
      ragEngine.deleteDocument(req.params.docId);
      res.json({ state: ragEngine.getPublicState() });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Delete failed' });
    }
  });

  app.post('/api/corpus/reset', (_req, res) => {
    try {
      ragEngine.resetCorpus();
      res.json({ state: ragEngine.getPublicState() });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Reset failed' });
    }
  });

  app.post('/api/chat', async (req, res) => {
    try {
      const { question } = req.body as { question?: string };
      if (!question || !question.trim()) {
        res.status(400).json({ error: 'Question cannot be empty.' });
        return;
      }
      const outcome = await ragEngine.answerQuestion(question.trim(), true);
      res.json({
        ...outcome,
        state: ragEngine.getPublicState(),
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Query failed' });
    }
  });

  app.post('/api/feedback', (req, res) => {
    try {
      const { logId, feedback } = req.body as { logId: string; feedback: MessageFeedback };
      const updated = ragEngine.recordFeedback(logId, feedback);
      res.json({ updated, state: ragEngine.getPublicState() });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Feedback failed' });
    }
  });

  app.post('/api/evaluate/run', async (_req, res) => {
    try {
      const snapshot = await ragEngine.runEvaluation();
      res.json({ snapshot, state: ragEngine.getPublicState() });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Evaluation run failed' });
    }
  });

  app.post('/api/evaluate/seed', async (_req, res) => {
    try {
      const created = await ragEngine.seedGoldenQuestionsFromCorpus();
      res.json({ created, state: ragEngine.getPublicState() });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Golden set seeding failed' });
    }
  });

  app.post('/api/evaluate/golden', (req, res) => {
    try {
      const body = req.body as {
        question: string;
        expectedAnswer: string;
        expectedSources: string[];
        shouldAbstain: boolean;
        category: string;
      };
      const item = ragEngine.addGoldenQuestion(body);
      res.json({ item, state: ragEngine.getPublicState() });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to add golden question' });
    }
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const PORT = 3000;
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`CourseLens RAG server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
