import type { LibraryPrompt } from './types';
import type { ChatMessage } from '../localai/engine';
import type { LoaderEvent, LocalDevice } from '../localai/model';

/** Which engine produced a rewrite — shown in the panel so users know. */
export type ProviderId = 'anthropic' | 'openai' | 'ollama' | 'local';

export type BgRequest =
  | { type: 'CLOUD_IMPROVE_REQUEST'; prompt: string; instruction?: string }
  /** Turn Local AI on and fetch/load the model (popup, options or panel). */
  | { type: 'LOCAL_MODEL_DOWNLOAD' }
  /** Turn Local AI off and delete the cached weights. */
  | { type: 'LOCAL_MODEL_REMOVE' }
  /** Offscreen model host → worker: load progress / ready / error. */
  | { type: 'LOCAL_MODEL_EVENT'; event: LoaderEvent }
  | { type: 'OPEN_OPTIONS' }
  | { type: 'AUTH_STATUS' }
  | { type: 'AUTH_SIGNIN'; email: string; password: string }
  | { type: 'AUTH_SIGNUP'; email: string; password: string }
  | { type: 'AUTH_SIGNOUT' }
  | { type: 'LIB_LIST' }
  | { type: 'LIB_SAVE'; title: string; text: string }
  | { type: 'LIB_DELETE'; id: string }
  | { type: 'PUBLIC_LIST' };

export type BgResponse =
  | { type: 'CLOUD_IMPROVE_RESULT'; ok: true; improved: string; source?: ProviderId }
  | { type: 'CLOUD_IMPROVE_RESULT'; ok: false; error: string };

export type AuthResponse =
  { ok: true; email: string | null; info?: string } | { ok: false; error: string };
export type LibraryResponse = { ok: true; prompts: LibraryPrompt[] } | { ok: false; error: string };

/** Sentinel error: no AI provider is configured — caller falls back to the built-in rewriter. */
export const NO_PROVIDER = 'NO_PROVIDER';

export type TabMessage = { type: 'TOGGLE_CARD' };

/** Worker → offscreen model host. `target` keeps other pages from answering. */
export type OffscreenRequest =
  | { target: 'offscreen'; type: 'LOAD' }
  | { target: 'offscreen'; type: 'GENERATE'; messages: ChatMessage[]; maxNewTokens: number };

export type OffscreenResponse =
  { ok: true; text?: string; device?: LocalDevice } | { ok: false; error: string };
