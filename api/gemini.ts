import { GoogleGenAI } from '@google/genai';
import {
  GEMINI_TASKS,
  isModelUnavailable,
  MODEL_CANDIDATES,
  type GeminiContents,
  type GeminiTask,
} from '../src/services/geminiPrompts.js';

const MAX_BODY_LENGTH = 50_000;

function fail(status: number, error: string): Response {
  return Response.json({ error }, { status });
}

export async function POST(request: Request): Promise<Response> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return fail(503, 'GEMINI_API_KEY is not configured');

  const raw = await request.text();
  if (raw.length > MAX_BODY_LENGTH) return fail(413, 'request too large');

  let task: GeminiTask;
  let contents: GeminiContents;
  try {
    const body = JSON.parse(raw);
    task = body.task;
    // 텍스트만 통과시킵니다.
    contents = body.contents.map((c: GeminiContents[number]) => ({
      role: c.role === 'model' ? 'model' : 'user',
      parts: c.parts.map((p) => ({ text: String(p.text) })),
    }));
    if (!Object.hasOwn(GEMINI_TASKS, task) || contents.length === 0) throw new Error();
  } catch {
    return fail(400, 'invalid request');
  }

  const ai = new GoogleGenAI({ apiKey });
  let lastStatus = 404;
  for (const model of MODEL_CANDIDATES) {
    try {
      const response = await ai.models.generateContent({
        model,
        contents,
        config: {
          ...GEMINI_TASKS[task],
          responseMimeType: 'application/json',
          temperature: 0.3,
        },
      });
      return Response.json({ text: response.text ?? '' });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      if (isModelUnavailable(message)) {
        lastStatus = (err as { status?: number }).status ?? lastStatus;
        continue;
      }
      console.error(message);
      const status = (err as { status?: number }).status;
      // 서버 키 문제는 사용자가 고칠 수 없으므로 '설정 오류'(503)로 알립니다.
      if (status === 401 || status === 403 || /API_KEY_INVALID|API key not valid/.test(message)) {
        return fail(503, 'server key rejected');
      }
      return fail(status ?? 502, 'Gemini request failed');
    }
  }
  return fail(lastStatus, 'no Gemini model available');
}
