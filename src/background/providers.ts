import type { Settings } from '../shared/types';
import { NO_PROVIDER, type ProviderId } from '../shared/messages';
import { cloudImprove, buildSystemPrompt } from './cloud';

export async function openaiImprove(
  prompt: string,
  settings: Settings,
  instruction?: string,
): Promise<string> {
  if (!settings.openaiKey) throw new Error('No OpenAI key configured');
  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${settings.openaiKey}`,
    },
    body: JSON.stringify({
      model: settings.openaiModel,
      temperature: 0.2,
      max_tokens: 1024,
      messages: [
        { role: 'system', content: buildSystemPrompt(instruction) },
        { role: 'user', content: prompt },
      ],
    }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`OpenAI API error ${res.status}`);
  const data = (await res.json()) as { choices?: { message?: { content?: string } }[] };
  const text = data.choices?.[0]?.message?.content?.trim();
  if (!text) throw new Error('Empty response from OpenAI');
  return text;
}

const OLLAMA = 'http://localhost:11434';

export async function ollamaImprove(
  prompt: string,
  settings: Settings,
  instruction?: string,
): Promise<string> {
  let model = settings.ollamaModel;
  if (!model) {
    const tags = await fetch(`${OLLAMA}/api/tags`, { signal: AbortSignal.timeout(1500) });
    if (!tags.ok) throw new Error('Ollama is not reachable on localhost:11434');
    const data = (await tags.json()) as { models?: { name: string }[] };
    model = data.models?.[0]?.name;
    if (!model) throw new Error('Ollama is running but has no models installed');
  }
  const res = await fetch(`${OLLAMA}/api/chat`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      model,
      stream: false,
      options: { temperature: 0.2 },
      messages: [
        { role: 'system', content: buildSystemPrompt(instruction) },
        { role: 'user', content: prompt },
      ],
    }),
    // Local models can be slow to first-load; give them room.
    signal: AbortSignal.timeout(120_000),
  });
  if (!res.ok) throw new Error(`Ollama error ${res.status}`);
  const data = (await res.json()) as { message?: { content?: string } };
  const text = data.message?.content?.trim();
  if (!text) throw new Error('Empty response from Ollama');
  return text;
}

export interface ProviderDeps {
  /** In-browser model runner. Only the extension has one; the CLI does not. */
  localModel?: (prompt: string, instruction?: string) => Promise<string>;
}

/**
 * Provider priority: Anthropic key → OpenAI key → local Ollama → Local AI
 * (the small in-browser model). Remote providers additionally require the
 * cloudEnabled opt-in; Ollama and Local AI only their own toggles (nothing
 * leaves the machine). Throws NO_PROVIDER when nothing is configured.
 */
export async function improveWithProviderInfo(
  prompt: string,
  settings: Settings,
  instruction?: string,
  deps: ProviderDeps = {},
): Promise<{ text: string; source: ProviderId }> {
  if (settings.cloudEnabled && settings.apiKey) {
    return { text: await cloudImprove(prompt, settings, instruction), source: 'anthropic' };
  }
  if (settings.cloudEnabled && settings.openaiKey) {
    return { text: await openaiImprove(prompt, settings, instruction), source: 'openai' };
  }
  if (settings.ollamaEnabled) {
    return { text: await ollamaImprove(prompt, settings, instruction), source: 'ollama' };
  }
  if (settings.localModelEnabled && deps.localModel) {
    return { text: await deps.localModel(prompt, instruction), source: 'local' };
  }
  throw new Error(NO_PROVIDER);
}

export async function improveWithBestProvider(
  prompt: string,
  settings: Settings,
  instruction?: string,
  deps?: ProviderDeps,
): Promise<string> {
  return (await improveWithProviderInfo(prompt, settings, instruction, deps)).text;
}
