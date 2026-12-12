import type { DocCategory, GoldenQuestion } from '../src/types/rag.ts';

export interface SeedDocumentInput {
  id: string;
  title: string;
  fileName: string;
  fileType: string;
  docCategory: DocCategory;
  rawText: string;
}

export const SEED_DOCUMENTS: SeedDocumentInput[] = [
  {
    id: 'doc-syllabus',
    title: 'CS 324 Syllabus & Policies',
    fileName: 'CS324_Syllabus_Fall2026.pdf',
    fileType: '.pdf',
    docCategory: 'syllabus',
    rawText: `CS 324 // FALL 2026
PAGE 1
STANFORD / APPLIED MACHINE LEARNING & NLP

## Course Overview and Logistics

CS 324 covers applied machine learning systems, retrieval-augmented genera-
tion, optimizer dynamics, and rigorous model evalua-
tion on noisy real-world corpora. Lectures meet Tuesdays and Thursdays from 1:30 PM to 2:50 PM in Gates Hall Room B01. Office hours are held by Prof. Elena Vance on Wednesdays 3:00–5:00 PM and by TAs daily in the Huang Basement cluster.

CS 324 // FALL 2026
PAGE 2

## Grading Breakdown Table

| Assessment Component | Weight | Drop Policy | Submission Format |
|---|---|---|---|
| Problem Sets (PS1–PS4) | 30% | Lowest PS dropped | Gradescope PDF + Colab |
| Midterm Exam (In-Class) | 25% | No drops | Closed-book, 1 cheat sheet |
| Final Project & Report | 35% | No drops | GitHub Repo + NeurIPS PDF |
| Paper Critiques & Lab | 10% | 2 missed labs forgiven | Canvas Markdown |

## Late Submission and Grace Period Policy

Every student receives a single automatic 24-hour grace period applicable to one Problem Set during the quarter without penalty. After the grace period is consumed, late submissions incur a flat 15% deduction per 24-hour window. No assign-
ments or project milestones are accepted more than 72 hours past the posted deadline unless accompanied by an academic dean's extension letter. The Midterm Exam and Final Project presentation cannot use the grace period.`,
  },
  {
    id: 'doc-lecture4',
    title: 'Lecture 04: Gradient Descent & Adaptive Optimizers',
    fileName: 'Lecture04_Optimization_Scanned.pdf',
    fileType: '.pdf',
    docCategory: 'lecture_slides',
    rawText: `LECTURE 04
CONFIDENTIAL DRAFT
PAGE 1

## Stochastic Gradient Descent with Momentum

In non-convex deep neural network landscapes, vanilla stochas-
tic gradient descent oscillates sharply across high-curvature ravines while crawling along flat directions. Adding classical Polyak momentum maintains an exponential moving average of past gradients:
v_t = beta * v_{t-1} + g_t, with typical momentum beta = 0.9.
Momentum damps high-frequency oscillations and accelerates conver-
gence through consistent low-curvature valleys.

PAGE 2
LECTURE 04

## AdamW vs L2 Regularization

Standard Adam couples L2 penalty directly inside the adaptive gradient scaling, meaning parameters with large historical squared gradients receive weaker weight decay. AdamW fixes this flaw by decoupling weight decay from the adaptive step:
theta_{t+1} = theta_t - eta * (m_hat_t / (sqrt(v_hat_t) + eps) + lambda * theta_t).

Recommended hyperparam-
eter defaults for transformer fine-tuning in CS 324:
- Optimizer: AdamW with decoupled weight decay lambda = 0.01
- Beta1 = 0.9, Beta2 = 0.999, epsilon = 1e-8
- Learning rate schedule: Linear warmup over the first 5% of total training steps, followed by cosine decay down to 10% of peak learning rate.
- Gradient clipping: Global norm clipped at 1.0 to prevent exploding updates on messy OCR batches.`,
  },
  {
    id: 'doc-lecture7',
    title: 'Lecture 07: Transformer Attention & KV-Cache',
    fileName: 'Lecture07_Transformers_Tables.pdf',
    fileType: '.pdf',
    docCategory: 'lecture_slides',
    rawText: `CS 324 // LECTURE 07
PAGE 1

## Scaled Dot-Product Attention

Given query matrix Q, key matrix K, and value matrix V with head dimension d_k, scaled dot-product attention computes:
Attention(Q, K, V) = softmax((Q * K^T) / sqrt(d_k)) * V.
Dividing by sqrt(d_k) prevents dot products from growing large in magnitude when d_k is high, which would otherwise push softmax into regions with vanishingly small gradients.

PAGE 2
CS 324 // LECTURE 07

## Attention Variant KV-Cache Comparison

| Attention Architecture | Key/Value Heads | KV-Cache Memory per Token | Inference Throughput Impact |
|---|---|---|---|
| Multi-Head Attention (MHA) | H_kv = H_q (e.g., 32) | 2 * n_layers * 32 * d_head * 2B | Baseline; memory-bandwidth bound |
| Multi-Query Attention (MQA) | H_kv = 1 shared head | 2 * n_layers * 1 * d_head * 2B | 32x KV reduction; slight quality drop |
| Grouped-Query Attention (GQA) | H_kv = 8 groups (4:1) | 2 * n_layers * 8 * d_head * 2B | 4x KV reduction; near-MHA accuracy |

## Rotary Position Embeddings (RoPE)

Rather than adding absolute positional vectors at the input layer, RoPE encodes relative token offsets directly inside the Q and K dot product by rotating 2D subspace pairs by an angle proportional to token position m * theta_i.`,
  },
  {
    id: 'doc-project-rubric',
    title: 'Final Project Rubric & Milestones',
    fileName: 'Project_Rubric_and_Milestones.pdf',
    fileType: '.pdf',
    docCategory: 'rubric',
    rawText: `FINAL PROJECT SPEC
PAGE 1

## Timeline, Team Size, and Deliverables

Students work in teams of 2 to 3 members (solo projects require prior instructor approval).
Key deadlines for Fall 2026:
- Project Proposal (2 pages): Due October 23, 2026 at 11:59 PM PT.
- Milestone 2 Baseline Checkpoint: Due November 20, 2026 at 11:59 PM PT.
- Final Project Report & Code Release: Due December 18, 2026 at 11:59 PM PT.
- Poster Session: December 19, 2026 from 2:00 PM to 5:00 PM in Gates Atrium.

PAGE 2
FINAL PROJECT SPEC

## Grading Rubric Breakdown

| Rubric Criterion | Share of Project Grade | Required Evidence |
|---|---|---|
| Baseline & Ablation Rigor | 30% | Minimum 3 baselines plus controlled component ablations |
| Error Analysis & Abstention | 25% | Failure taxonomy on 30+ real errors and calibration metrics |
| Engineering & Reproducibility | 25% | Deterministic seed, README setup, clean eval script |
| Writing & Poster Clarity | 20% | Concise NeurIPS 8-page format with clear figures |

Note: Projects building Retrieval-Augmented Generation systems must report both RAGAS faithfulness and their "I don't know" false-abstention rate on an out-of-domain challenge split.`,
  },
  {
    id: 'doc-midterm-notes',
    title: 'Midterm Review & Evaluation Guide',
    fileName: 'Midterm_Review_Notes.md',
    fileType: '.md',
    docCategory: 'notes',
    rawText: `## Calibration and Expected Calibration Error (ECE)

A classifier is well-calibrated when predicted confidence matches empirical accuracy: among all predictions made with 0.80 confidence, roughly 80% should be correct. Temperature scaling adjusts logits by a learned scalar T > 0 on a held-out validation set without altering argmax accuracy.

## RAG Evaluation Metrics Summary

When auditing a retrieval-augmented system on noisy documents:
- Faithfulness measures whether every factual claim in the generated answer is entailed by the retrieved context chunks (target >= 0.85).
- Context Precision measures whether relevant chunks appear near the top of the retrieved ranking rather than buried under noise.
- Context Recall measures how much of the ground-truth answer information was successfully retrieved from the corpus.
- Answer Relevancy checks whether the response directly addresses the user's question without off-topic padding.

## Bias-Variance Tradeoff Reminder

Increasing model capacity or decreasing regularization reduces bias while increasing variance. Early stopping and weight decay act as implicit and explicit variance-reduction mechanisms.`,
  },
];

export const SEED_GOLDEN_SET: GoldenQuestion[] = [
  {
    id: 'gq-1',
    question: 'What are the grading weights for all four assessment components in CS 324?',
    expectedAnswer:
      'Problem Sets are 30%, the Midterm Exam is 25%, the Final Project & Report is 35%, and Paper Critiques & Lab are 10%.',
    expectedSources: ['CS324_Syllabus_Fall2026.pdf'],
    shouldAbstain: false,
    category: 'Table Extraction',
  },
  {
    id: 'gq-2',
    question: 'When is the Final Project Report due and what happens if a problem set is submitted 40 hours late after using the grace period?',
    expectedAnswer:
      'The Final Project Report is due December 18, 2026 at 11:59 PM PT. After the single 24-hour grace period is used, late problem sets incur a 15% penalty per 24-hour window (so 40 hours late incurs two windows / 30% deduction, and nothing is accepted past 72 hours).',
    expectedSources: ['CS324_Syllabus_Fall2026.pdf', 'Project_Rubric_and_Milestones.pdf'],
    shouldAbstain: false,
    category: 'Multi-Doc Synthesis',
  },
  {
    id: 'gq-3',
    question: 'Why does AdamW decouple weight decay from the adaptive gradient step, and what learning rate warmup is recommended?',
    expectedAnswer:
      'In standard Adam, L2 penalty is scaled by historical squared gradients, weakening decay for high-gradient parameters; AdamW applies decoupled weight decay (lambda = 0.01) directly to weights. Recommended warmup is linear warmup over the first 5% of training steps followed by cosine decay to 10% of peak LR.',
    expectedSources: ['Lecture04_Optimization_Scanned.pdf'],
    shouldAbstain: false,
    category: 'OCR / Hyphenation',
  },
  {
    id: 'gq-4',
    question: 'How much KV-cache memory reduction does Grouped-Query Attention (GQA) achieve compared to Multi-Head Attention (MHA)?',
    expectedAnswer:
      'With 8 KV groups versus 32 query heads (4:1 ratio), GQA achieves a 4x KV-cache memory reduction compared to MHA while maintaining near-MHA accuracy.',
    expectedSources: ['Lecture07_Transformers_Tables.pdf'],
    shouldAbstain: false,
    category: 'Table Extraction',
  },
  {
    id: 'gq-5',
    question: 'What share of the Final Project grade is allocated to Error Analysis & Abstention, and what extra metrics are required for RAG projects?',
    expectedAnswer:
      'Error Analysis & Abstention accounts for 25% of the project grade. RAG projects must report both RAGAS faithfulness and their "I don\'t know" false-abstention rate on an out-of-domain challenge split.',
    expectedSources: ['Project_Rubric_and_Milestones.pdf'],
    shouldAbstain: false,
    category: 'Rubric Lookup',
  },
  {
    id: 'gq-6',
    question: 'What is the difference between Faithfulness and Context Recall in RAG evaluation?',
    expectedAnswer:
      'Faithfulness measures whether every factual claim in the generated answer is entailed by the retrieved chunks (target >= 0.85), whereas Context Recall measures how much of the ground-truth answer information was successfully retrieved from the corpus.',
    expectedSources: ['Midterm_Review_Notes.md'],
    shouldAbstain: false,
    category: 'Conceptual',
  },
  {
    id: 'gq-7',
    question: 'What is the annual cost of a Stanford student campus parking permit for Fall 2026?',
    expectedAnswer: 'I don\'t know based on the available course materials.',
    expectedSources: [],
    shouldAbstain: true,
    category: 'Out-of-Scope Abstention',
  },
  {
    id: 'gq-8',
    question: 'Which programming language does the course require for the Rust kernel optimization lab?',
    expectedAnswer: 'I don\'t know based on the available course materials.',
    expectedSources: [],
    shouldAbstain: true,
    category: 'Adversarial Abstention',
  },
];
