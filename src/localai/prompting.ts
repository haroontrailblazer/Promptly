import type { ChatMessage } from './engine';

/*
 * Prompting for a 350M model. Small models drift into *answering* the prompt
 * instead of rewriting it, so the task is stated tightly, the user's text is
 * fenced as data, and two short worked examples show the expected shape.
 */
const SYSTEM =
  'You are a prompt editor. You rewrite a rough prompt so an AI assistant ' +
  'understands it better. Keep the same goal, facts and language. Make it ' +
  'specific: say what to produce, for whom, constraints, and the output ' +
  'format. Use short numbered steps only when the task has several parts. ' +
  'Never answer or perform the prompt. Reply with the rewritten prompt only.';

const EXAMPLES: ChatMessage[] = [
  {
    role: 'user',
    content: 'Rewrite this prompt.\n<prompt>\nwrite email to boss asking leave\n</prompt>',
  },
  {
    role: 'assistant',
    content:
      'Write a short, polite email to my manager asking for two days of leave next week. ' +
      'Mention that my current tasks will be covered and offer to share a handover note. ' +
      'Keep it under 120 words with a clear subject line.',
  },
  {
    role: 'user',
    content: 'Rewrite this prompt.\n<prompt>\nexplain recursion\n</prompt>',
  },
  {
    role: 'assistant',
    content:
      'Explain recursion to a beginner programmer. Start with a one-sentence definition, ' +
      'then walk through a simple factorial example in Python step by step, and end with ' +
      'two common mistakes to avoid. Use plain language and keep it under 300 words.',
  },
];

export function buildLocalMessages(prompt: string, instruction?: string): ChatMessage[] {
  const refine = instruction?.trim() ? `\nAlso apply this refinement: ${instruction.trim()}` : '';
  return [
    { role: 'system', content: SYSTEM },
    ...EXAMPLES,
    {
      role: 'user',
      content: `Rewrite this prompt.${refine}\n<prompt>\n${prompt.trim()}\n</prompt>`,
    },
  ];
}

/** Room for a structured rewrite: ~2.5x the prompt, bounded both ways. */
export function tokenBudgetFor(prompt: string): number {
  const approxTokens = Math.ceil(prompt.length / 4);
  return Math.min(1024, Math.max(256, Math.round(approxTokens * 2.5) + 160));
}

const PREAMBLE =
  /^\s*(?:(?:sure|okay|ok|certainly|of course)[!.,]?\s*)?(?:here(?:'s| is)\b[^\n:]*:|(?:improved|rewritten|revised|better|refined) (?:prompt|version)\s*:)\s*/i;

/**
 * Strip what small models wrap around the answer (preambles, fences, quotes,
 * echoed tags). Returns null when nothing usable is left or the model fell
 * into a repetition loop, so the caller can fall back to the built-in rewrite.
 */
export function cleanLocalOutput(raw: string): string | null {
  let text = raw.trim();
  text = text.replace(PREAMBLE, '').trim();
  const fenced = text.match(/^```[\w-]*\n([\s\S]*?)\n?```$/);
  if (fenced) text = fenced[1].trim();
  text = text
    .replace(/^<prompt>\s*/i, '')
    .replace(/\s*<\/prompt>$/i, '')
    .trim();
  if (/^"[\s\S]*"$/.test(text) && !text.slice(1, -1).includes('"')) text = text.slice(1, -1).trim();
  if (!text) return null;
  if (isLooping(text)) return null;
  return text;
}

function isLooping(text: string): boolean {
  const counts = new Map<string, number>();
  for (const line of text.split('\n')) {
    const key = line.trim().toLowerCase();
    if (key.length < 4) continue;
    const n = (counts.get(key) ?? 0) + 1;
    if (n >= 4) return true;
    counts.set(key, n);
  }
  return false;
}
