import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT || 3000);
const isProd = process.env.NODE_ENV === 'production';

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/gemini/status', (_req, res) => {
    res.json({ serverConfigured: Boolean(process.env.GEMINI_API_KEY) });
  });

  app.post('/api/gemini/context', async (req, res) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'GEMINI_API_KEY_NOT_CONFIGURED',
        message: 'Chưa cấu hình GEMINI_API_KEY trên máy chủ.',
      });
      return;
    }

    const body = req.body || {};
    const word = String(body.word || '').trim();
    const pos = String(body.pos || '').trim();
    const vi = String(body.vi || '').trim();
    const example = String(body.example || '').trim();
    const previousText = String(body.previousText || '').trim();

    if (!word) {
      res.status(400).json({ error: 'INVALID_WORD', message: 'Thiếu từ khóa cần tạo ngữ cảnh.' });
      return;
    }

    const shortMeaning = vi.split(';')[0].trim() || vi;
    const posLabel = pos || 'standard usage';
    const prompt = `You are an expert English–Vietnamese TOEIC & general English teacher.
Generate a completely fresh, natural, cohesive 3–5 sentence English Context Story (45–85 words) built around ONE realistic everyday or workplace situation for ONLY ONE target item:
- Target keyword/expression: "${word}"
- Part of speech / grammar category: "${posLabel}"
- Core Vietnamese meaning: "${shortMeaning || word}"
${example ? `- Reference example (do NOT copy this): "${example}"` : ''}
${previousText ? `- Previous story (use a COMPLETELY DIFFERENT situation): "${previousText}"` : ''}

Strict rules:
1. Feature ONLY "${word}" as the target vocabulary item. Do NOT weave in unrelated or random vocabulary words from any list.
2. Use "${word}" (or a natural inflected/grammatical form of it) 1 to 2 times, strictly respecting its part of speech (${posLabel}) and natural English syntax.
3. The story MUST contain 3 to 5 clear, connected sentences with natural flow.
4. Provide a natural, full Vietnamese translation of the entire 3–5 sentence story in "vi".
5. Provide "grammarNote": 1 concise Vietnamese explanation ONLY if the story illustrates a genuinely notable grammar pattern or collocation around "${word}" (otherwise return ""). Do NOT invent unrelated grammar rules.
6. Create 1 clear multiple-choice question in "question":
   - "q": "Trong đoạn văn trên, “${word}” mang nghĩa nào?"
   - "answer": short, natural Vietnamese meaning of "${word}" as used in the story (matching "${shortMeaning || word}").
   - "distractors": array of EXACTLY 2 plausible wrong Vietnamese meanings that MUST belong to the EXACT SAME part of speech (${posLabel}) and must NOT be synonymous with "${answerHint(shortMeaning)}".
   - "explain": 1 concise Vietnamese sentence explaining why the answer fits the context.`;

    try {
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              text: { type: Type.STRING, description: 'Natural 3-5 sentence English context story using only the target word.' },
              vi: { type: Type.STRING, description: 'Natural Vietnamese translation of the full 3-5 sentence story.' },
              grammarNote: { type: Type.STRING, description: 'Notable grammar/structure note in Vietnamese if relevant, else empty string.' },
              question: {
                type: Type.OBJECT,
                properties: {
                  q: { type: Type.STRING },
                  answer: { type: Type.STRING },
                  distractors: {
                    type: Type.ARRAY,
                    items: { type: Type.STRING },
                  },
                  explain: { type: Type.STRING },
                },
                required: ['q', 'answer', 'distractors', 'explain'],
              },
            },
            required: ['text', 'vi', 'grammarNote', 'question'],
          },
        },
      });

      const raw = (response.text || '').trim();
      const parsed = JSON.parse(raw);
      if (!parsed?.text || !parsed?.question?.answer) {
        res.status(502).json({ error: 'BAD_MODEL_OUTPUT', message: 'Phản hồi AI chưa đúng định dạng.' });
        return;
      }

      res.json(parsed);
    } catch (err: any) {
      const status = typeof err?.status === 'number' ? err.status : 500;
      res.status(status >= 400 && status < 600 ? status : 500).json({
        error: 'GEMINI_ERROR',
        message: err?.message || 'Không thể tạo ngữ cảnh mới từ Gemini API.',
      });
    }
  });

  app.post('/api/gemini/dictionary', async (req, res) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'GEMINI_API_KEY_NOT_CONFIGURED',
        message: 'Chưa cấu hình GEMINI_API_KEY trên máy chủ.',
      });
      return;
    }

    const body = req.body || {};
    const selectedText = String(body.selectedText || '').trim();
    const lemma = String(body.lemma || '').trim();
    const sentence = String(body.sentence || '').trim();
    const paragraph = String(body.paragraph || '').trim();
    const sourceModule = String(body.sourceModule || '').trim();
    const localHint = body.localHint ? JSON.stringify(body.localHint).slice(0, 1200) : '';

    if (!selectedText || selectedText.length > 140) {
      res.status(400).json({ error: 'INVALID_SELECTION', message: 'Từ hoặc cụm từ cần tra không hợp lệ.' });
      return;
    }

    const prompt = `You are a lexicographer and contextual English-Vietnamese dictionary engine.
Analyze the user's selected English word or phrase inside its exact reading context.

INPUT:
- Selected text: "${answerHint(selectedText)}"
- Candidate lemma: "${answerHint(lemma || selectedText)}"
- Sentence containing selection: "${answerHint(sentence)}"
- Surrounding paragraph: "${answerHint(paragraph.slice(0, 700))}"
- App module: "${answerHint(sourceModule || 'general')}"
${localHint ? `- Existing local notebook/dictionary data: ${localHint}` : ''}

STRICT RULES:
1. Identify the base headword/lemma ("lemma"). If the user selected an inflected verb/noun (e.g. "checking" -> "check", "stood" -> "stand", "categories" -> "category"), set "lemma" to the base form and explain the grammatical form in "grammarRole".
2. If the user selected part of a multi-word phrasal verb or idiom visible in the sentence (e.g. selected "stand" in "stand over me", or "point" in "makes a point of checking"), set "phraseSuggestion" to the full phrase present in the sentence (else "").
3. Determine "posInContext", "contextualMeaning" (in Vietnamese), and "contextExplanation" (why this meaning fits the sentence). If the sentence is empty or too ambiguous, state clearly in "contextExplanation" that context is insufficient rather than guessing.
4. If the selected word/phrase is used unnaturally or ungrammatically in the sentence (e.g. "alongside stand over" or wrong preposition), explain the issue clearly in "usageWarning" (else "").
5. Provide "viMeanings" (array of distinct senses: { "meaning": Vietnamese, "pos": English/Vietnamese POS, "isContextMatch": boolean }) with the context-matching sense first.
6. Only include verified "ipa", "ipaUs", "cefr", "collocations", "phrasalOrIdioms", "synonyms", "antonyms", "wordFamily", "commonMistakes". Leave arrays empty [] or strings "" if not reliably applicable — NEVER fabricate fake data.
7. Provide 1-2 natural bilingual "examples" ({ "en", "vi" }) matching the contextual sense.`;

    try {
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              headword: { type: Type.STRING },
              lemma: { type: Type.STRING },
              isPhrase: { type: Type.BOOLEAN },
              phraseSuggestion: { type: Type.STRING },
              ipa: { type: Type.STRING },
              ipaUs: { type: Type.STRING },
              posInContext: { type: Type.STRING },
              grammarRole: { type: Type.STRING },
              cefr: { type: Type.STRING },
              contextualMeaning: { type: Type.STRING },
              contextExplanation: { type: Type.STRING },
              usageWarning: { type: Type.STRING },
              defEn: { type: Type.STRING },
              viMeanings: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    meaning: { type: Type.STRING },
                    pos: { type: Type.STRING },
                    isContextMatch: { type: Type.BOOLEAN },
                  },
                  required: ['meaning', 'pos', 'isContextMatch'],
                },
              },
              examples: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    en: { type: Type.STRING },
                    vi: { type: Type.STRING },
                  },
                  required: ['en', 'vi'],
                },
              },
              collocations: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    en: { type: Type.STRING },
                    vi: { type: Type.STRING },
                  },
                  required: ['en', 'vi'],
                },
              },
              phrasalOrIdioms: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    phrase: { type: Type.STRING },
                    vi: { type: Type.STRING },
                  },
                  required: ['phrase', 'vi'],
                },
              },
              synonyms: { type: Type.ARRAY, items: { type: Type.STRING } },
              antonyms: { type: Type.ARRAY, items: { type: Type.STRING } },
              wordFamily: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    w: { type: Type.STRING },
                    pos: { type: Type.STRING },
                    vi: { type: Type.STRING },
                  },
                  required: ['w', 'pos', 'vi'],
                },
              },
              commonMistakes: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    wrong: { type: Type.STRING },
                    right: { type: Type.STRING },
                    why: { type: Type.STRING },
                  },
                  required: ['wrong', 'right', 'why'],
                },
              },
            },
            required: [
              'headword',
              'lemma',
              'isPhrase',
              'posInContext',
              'contextualMeaning',
              'contextExplanation',
              'viMeanings',
              'examples',
            ],
          },
        },
      });

      const raw = (response.text || '').trim();
      const parsed = JSON.parse(raw);
      if (!parsed?.headword || !Array.isArray(parsed?.viMeanings)) {
        res.status(502).json({ error: 'BAD_MODEL_OUTPUT', message: 'Phản hồi từ điển AI chưa đúng định dạng.' });
        return;
      }
      res.json(parsed);
    } catch (err: any) {
      const status = typeof err?.status === 'number' ? err.status : 500;
      res.status(status >= 400 && status < 600 ? status : 500).json({
        error: 'GEMINI_ERROR',
        message: err?.message || 'Không thể tra cứu ngữ cảnh bằng Gemini API.',
      });
    }
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

function answerHint(s: string): string {
  return s.replace(/"/g, "'");
}

startServer().catch(err => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
