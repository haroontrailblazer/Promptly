import { useEffect, useState } from 'react';
import type { Settings } from '../shared/types';
import { getSettings, onSettingsChanged, patchSettings } from '../shared/storage';
import { getLocalStatus, onLocalStatusChanged } from '../shared/localStatus';
import { DEFAULT_LOCAL_STATUS, type LocalModelStatus } from '../localai/model';
import type { BgRequest } from '../shared/messages';
import { LocalAiControl } from '../ui/LocalAiControl';
import { CloudIcon, GlobeIcon, PMark, ServerIcon } from '../ui/icons';

type Mode = 'popup' | 'page';

const send = (msg: BgRequest) => chrome.runtime.sendMessage(msg).catch(() => undefined);

function useSystemDark() {
  const [dark, setDark] = useState(() => window.matchMedia('(prefers-color-scheme: dark)').matches);
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const on = (e: MediaQueryListEvent) => setDark(e.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return dark;
}

function Row({
  icon,
  title,
  detail,
  children,
}: {
  icon?: React.ReactNode;
  title: string;
  detail?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="pl-row">
      {icon && <span className="pl-tile">{icon}</span>}
      <div className="pl-row-text">
        <b>{title}</b>
        {detail && <span>{detail}</span>}
      </div>
      {children}
    </div>
  );
}

function Switch({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (on: boolean) => void;
}) {
  return (
    <input
      type="checkbox"
      role="switch"
      className="pl-switch"
      aria-label={label}
      checked={checked}
      onChange={(e) => onChange(e.target.checked)}
    />
  );
}

export default function App({ mode }: { mode: Mode }) {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [local, setLocal] = useState<LocalModelStatus>(DEFAULT_LOCAL_STATUS);
  const [host, setHost] = useState<string | null>(null);
  const [ollamaStatus, setOllamaStatus] = useState<string | null>(null);
  const sysDark = useSystemDark();

  useEffect(() => {
    void getSettings().then(setSettings);
    onSettingsChanged(setSettings);
    void getLocalStatus().then(setLocal);
    onLocalStatusChanged(setLocal);
    if (mode === 'popup') {
      void chrome.tabs.query({ active: true, currentWindow: true }).then(([tab]) => {
        try {
          const url = tab?.url ? new URL(tab.url) : null;
          setHost(url && /^https?:$/.test(url.protocol) ? url.hostname : null);
        } catch {
          setHost(null);
        }
      });
    }
  }, [mode]);

  // Theme follows the user's choice, else the OS — same rule as the overlay.
  useEffect(() => {
    const theme = settings?.theme ?? 'system';
    const dark = theme === 'dark' || (theme === 'system' && sysDark);
    document.documentElement.className = `pl-theme ${dark ? 'pl-dark' : 'pl-light'}`;
  }, [settings?.theme, sysDark]);

  if (!settings) return null;

  const patch = async (p: Partial<Settings>) => setSettings(await patchSettings(p));

  const toggleSite = async () => {
    if (!host) return;
    const disabled = settings.disabledSites.includes(host);
    await patch({
      disabledSites: disabled
        ? settings.disabledSites.filter((h) => h !== host)
        : [...settings.disabledSites, host],
    });
  };

  const toggleCloud = async (on: boolean) => {
    if (on) {
      const granted = await chrome.permissions.request({
        origins: ['https://api.anthropic.com/*', 'https://api.openai.com/*'],
      });
      if (!granted) return;
    }
    await patch({ cloudEnabled: on });
  };

  const toggleOllama = async (on: boolean) => {
    if (on) {
      const granted = await chrome.permissions.request({ origins: ['http://localhost/*'] });
      if (!granted) return;
      try {
        const res = await fetch('http://localhost:11434/api/tags', {
          signal: AbortSignal.timeout(1500),
        });
        const data = (await res.json()) as { models?: { name: string }[] };
        const names = (data.models ?? []).map((m) => m.name);
        setOllamaStatus(
          names.length
            ? `Detected · using ${names[0]}`
            : 'Running, but no models yet. Run: ollama pull llama3.2',
        );
      } catch {
        setOllamaStatus('Not detected on localhost:11434. Is Ollama running?');
      }
    } else {
      setOllamaStatus(null);
    }
    await patch({ ollamaEnabled: on });
  };

  const siteOn = host ? !settings.disabledSites.includes(host) : false;

  const version = chrome.runtime.getManifest().version;
  const openOptions = (e: React.MouseEvent) => {
    e.preventDefault();
    void chrome.runtime.openOptionsPage();
  };

  return (
    <main className="pl-app">
      <header className="pl-header">
        <span className="pl-logo">
          <PMark size={mode === 'page' ? 20 : 16} />
        </span>
        <div className="pl-header-text">
          <h1>Promptly</h1>
          <span>{mode === 'page' ? 'Settings' : `v${version} · Prompt coach`}</span>
        </div>
        <Switch
          label="Turn Promptly on or off"
          checked={settings.enabled}
          onChange={(on) => void patch({ enabled: on })}
        />
      </header>

      {host && (
        <section className="pl-section">
          <Row
            icon={<GlobeIcon />}
            title={host}
            detail={siteOn ? 'Promptly is on for this site' : 'Promptly is off for this site'}
          >
            <Switch
              label={`Use Promptly on ${host}`}
              checked={siteOn}
              onChange={() => void toggleSite()}
            />
          </Row>
        </section>
      )}

      <section className="pl-section">
        <div className="pl-section-head">
          <span className="pl-eyebrow">AI rewrites</span>
        </div>
        <div className="pl-section-block">
          <LocalAiControl
            status={local}
            enabled={settings.localModelEnabled}
            variant={mode === 'popup' ? 'row' : 'card'}
            onDownload={() => void send({ type: 'LOCAL_MODEL_DOWNLOAD' })}
            onRemove={() => void send({ type: 'LOCAL_MODEL_REMOVE' })}
            onToggle={(on) => void patch({ localModelEnabled: on })}
          />
        </div>
        <Row icon={<CloudIcon />} title="Cloud AI" detail="Claude or OpenAI with your own API key">
          <Switch
            label="Use cloud AI with your API key"
            checked={settings.cloudEnabled}
            onChange={(on) => void toggleCloud(on)}
          />
        </Row>
        {settings.cloudEnabled && (
          <div className="pl-keys">
            <label className="pl-field">
              <span className="pl-field-label">Anthropic API key · stored on this device</span>
              <input
                type="password"
                className="pl-input"
                value={settings.apiKey ?? ''}
                placeholder="sk-ant-…"
                onChange={(e) => void patch({ apiKey: e.target.value || undefined })}
              />
            </label>
            <label className="pl-field">
              <span className="pl-field-label">OpenAI API key · stored on this device</span>
              <input
                type="password"
                className="pl-input"
                value={settings.openaiKey ?? ''}
                placeholder="sk-…"
                onChange={(e) => void patch({ openaiKey: e.target.value || undefined })}
              />
            </label>
          </div>
        )}
        <Row
          icon={<ServerIcon />}
          title="Ollama"
          detail={ollamaStatus ?? 'Use a model you already run locally'}
        >
          <Switch
            label="Use a local Ollama server"
            checked={settings.ollamaEnabled}
            onChange={(on) => void toggleOllama(on)}
          />
        </Row>
      </section>
      <p className="pl-order-hint">Order: your API key → Ollama → Local AI → built-in rules.</p>

      <section className="pl-section">
        <Row title="Appearance">
          <div className="pl-seg" role="radiogroup" aria-label="Appearance">
            {(['system', 'light', 'dark'] as const).map((t) => (
              <button
                key={t}
                className="pl-seg-item"
                role="radio"
                aria-checked={settings.theme === t}
                aria-pressed={settings.theme === t}
                onClick={() => void patch({ theme: t })}
              >
                {t[0].toUpperCase() + t.slice(1)}
              </button>
            ))}
          </div>
        </Row>
      </section>

      <footer className="pl-footer">
        <span className="pl-shortcut">
          <kbd className="pl-kbd">Ctrl Shift P</kbd> opens the panel
        </span>
        {mode === 'popup' ? (
          <a href="#" className="pl-link" onClick={openOptions}>
            All settings
          </a>
        ) : (
          <span>Prompts stay on your device unless you use cloud AI.</span>
        )}
      </footer>
    </main>
  );
}
