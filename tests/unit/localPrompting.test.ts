import { describe, expect, it } from 'vitest';
import { buildLocalMessages, cleanLocalOutput, tokenBudgetFor } from '../../src/localai/prompting';

describe('buildLocalMessages', () => {
  it('puts the user prompt only in the final user turn, fenced as data', () => {
    const msgs = buildLocalMessages('make website for my bakery');
    const last = msgs[msgs.length - 1];
    expect(last.role).toBe('user');
    expect(last.content).toMatch(/<prompt>\nmake website for my bakery\n<\/prompt>/);
    // The prompt is text to rewrite, never an instruction to the model.
    expect(
      msgs
        .filter((m) => m.role === 'system')
        .map((m) => m.content)
        .join(),
    ).not.toContain('bakery');
  });

  it('carries a refinement instruction into the final turn', () => {
    const msgs = buildLocalMessages('write a cover letter', 'make it formal');
    expect(msgs[msgs.length - 1].content).toContain('make it formal');
  });

  it('omits the refinement line when there is no instruction', () => {
    const msgs = buildLocalMessages('write a cover letter');
    expect(msgs[msgs.length - 1].content).not.toMatch(/refinement/i);
  });
});

describe('cleanLocalOutput', () => {
  it.each([
    ['Here is the improved prompt:\n\nWrite a haiku about rain.', 'Write a haiku about rain.'],
    ['Improved prompt: Write a haiku about rain.', 'Write a haiku about rain.'],
    ["Sure! Here's a clearer version:\nWrite a haiku about rain.", 'Write a haiku about rain.'],
    ['```\nWrite a haiku about rain.\n```', 'Write a haiku about rain.'],
    ['```text\nWrite a haiku about rain.\n```', 'Write a haiku about rain.'],
    ['"Write a haiku about rain."', 'Write a haiku about rain.'],
    ['<prompt>\nWrite a haiku about rain.\n</prompt>', 'Write a haiku about rain.'],
    ['  Write a haiku about rain.  \n', 'Write a haiku about rain.'],
  ])('strips wrapper noise from %j', (raw, want) => {
    expect(cleanLocalOutput(raw)).toBe(want);
  });

  it('keeps internal structure such as numbered steps', () => {
    const body = 'Act as a baker.\n\n1. List three cakes.\n2. Give prices.';
    expect(cleanLocalOutput(body)).toBe(body);
  });

  it('returns null for empty output', () => {
    expect(cleanLocalOutput('   \n ')).toBeNull();
    expect(cleanLocalOutput('Here is the improved prompt:')).toBeNull();
  });

  it('returns null when the model fell into a repetition loop', () => {
    const loop = 'Write a poem.\n' + 'Make it rhyme.\n'.repeat(6);
    expect(cleanLocalOutput(loop)).toBeNull();
  });
});

describe('tokenBudgetFor', () => {
  it('gives short prompts room to grow into a structured rewrite', () => {
    expect(tokenBudgetFor('make website')).toBeGreaterThanOrEqual(256);
  });

  it('grows with the prompt but stays bounded', () => {
    const long = 'word '.repeat(4000);
    expect(tokenBudgetFor('word '.repeat(300))).toBeGreaterThan(tokenBudgetFor('make website'));
    expect(tokenBudgetFor(long)).toBeLessThanOrEqual(1024);
  });
});
