import 'dotenv/config';
import path from 'node:path';
import crypto from 'node:crypto';

export type LlmProvider = 'gemini' | 'groq' | 'openrouter' | 'openai' | 'local';

function parseKeyList(single?: string, list?: string): string[] {
  const keys = [
    ...(list ? list.split(',') : []),
    ...(single ? [single] : []),
  ]
    .map((k) => k.trim())
    .filter(Boolean);
  return Array.from(new Set(keys));
}

function detectProvider(): LlmProvider {
  const explicit = (process.env.LLM_PROVIDER || '').toLowerCase().trim();
  const hasGroq = parseKeyList(process.env.GROQ_API_KEY, process.env.GROQ_API_KEYS).length > 0;
  if (explicit === 'gemini' && process.env.GEMINI_API_KEY) return 'gemini';
  if (explicit === 'groq' && hasGroq) return 'groq';
  if (explicit === 'openrouter' && process.env.OPENROUTER_API_KEY) return 'openrouter';
  if (explicit === 'openai' && process.env.OPENAI_API_KEY) return 'openai';
  if (explicit === 'local') return 'local';
  if (process.env.GEMINI_API_KEY) return 'gemini';
  if (hasGroq) return 'groq';
  if (process.env.OPENROUTER_API_KEY) return 'openrouter';
  if (process.env.OPENAI_API_KEY) return 'openai';
  return 'local';
}

export const config = {
  port: Number(process.env.PORT || 3000),
  dbPath: process.env.DB_PATH || path.resolve(process.cwd(), 'data', 'twiggy.sqlite'),
  dataDir: process.env.DATA_DIR || path.resolve(process.cwd(), 'data'),
  tokenSecret: process.env.TOKEN_SECRET || crypto.randomBytes(32).toString('hex'),
  publicBaseUrl: process.env.PUBLIC_BASE_URL || `http://localhost:${process.env.PORT || 3000}`,
  simulatorStepMs: Number(process.env.SIMULATOR_STEP_MS || 4500),
  confirmationTtlMs: Number(process.env.CONFIRMATION_TTL_MS || 5 * 60 * 1000), // 5 min
  highValueThreshold: 2000, // ₹2,000 guardrail (M5)
  deliveryFeeFlat: 25,
  freeDeliveryAbove: 499,
  gstRate: 0.05,
  llmProvider: detectProvider(),
  geminiApiKey: process.env.GEMINI_API_KEY || '',
  geminiModel: process.env.GEMINI_MODEL || 'gemini-2.5-flash',
  groqApiKey: process.env.GROQ_API_KEY || '',
  groqApiKeys: parseKeyList(process.env.GROQ_API_KEY, process.env.GROQ_API_KEYS),
  groqModel: process.env.GROQ_MODEL || 'openai/gpt-oss-120b',
  openrouterApiKey: process.env.OPENROUTER_API_KEY || '',
  openrouterModel: process.env.OPENROUTER_MODEL || 'google/gemini-2.5-flash',
  openaiApiKey: process.env.OPENAI_API_KEY || '',
  openaiModel: process.env.OPENAI_MODEL || 'gpt-4o-mini',
};

export function getActiveLlmProvider(): LlmProvider {
  return detectProvider();
}
