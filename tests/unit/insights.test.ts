import { describe, it, expect } from 'vitest';
import { bandOf, scoreLift, breakdownHint } from '../../src/overlay/insights';
import { localDetail } from '../../src/ui/localAiText';
import { DEFAULT_LOCAL_STATUS } from '../../src/localai/model';

describe('bandOf', () => {
  it('maps scores to Strong, Okay and Weak at 80 and 50', () => {
    expect(bandOf(80)).toEqual({ band: 'good', label: 'Strong' });
    expect(bandOf(79)).toEqual({ band: 'mid', label: 'Okay' });
    expect(bandOf(50)).toEqual({ band: 'mid', label: 'Okay' });
    expect(bandOf(49)).toEqual({ band: 'low', label: 'Weak' });
  });
});

describe('scoreLift', () => {
  it('reports the before and after scores when the rewrite scores higher', () => {
    expect(scoreLift(54, 88)).toEqual({ before: 54, after: 88 });
  });

  it('stays quiet when the rewrite does not score higher', () => {
    expect(scoreLift(70, 70)).toBeNull();
    expect(scoreLift(70, 60)).toBeNull();
  });
});

describe('breakdownHint', () => {
  const components = {
    clarity: 72,
    context: 38,
    constraints: 45,
    outputFormat: 30,
    objective: 82,
    ambiguity: 60,
    aiReadiness: 58,
  };

  it('names the two weakest areas when the prompt is below 80', () => {
    expect(breakdownHint(components, 54)).toBe('Work on Output Format and Context to reach 80.');
  });

  it('says nothing is urgent once the prompt is strong', () => {
    expect(breakdownHint(components, 86)).toBe('Strong prompt. Nothing urgent to fix.');
  });
});

describe('localDetail', () => {
  const base = { ...DEFAULT_LOCAL_STATUS };

  it('offers the download size when the model is not installed', () => {
    expect(localDetail({ ...base, phase: 'absent' }, false)).toBe(
      'Not installed · 255 MB download',
    );
  });

  it('shows the download percentage', () => {
    expect(
      localDetail({ ...base, phase: 'downloading', loaded: 118_000_000, total: 255_000_000 }, true),
    ).toBe('Downloading · 46%');
  });

  it('names the device once ready and turned on', () => {
    const ready = { ...base, phase: 'ready' as const, downloaded: true };
    expect(localDetail({ ...ready, device: 'webgpu' }, true)).toBe('Ready · runs on your GPU');
    expect(localDetail({ ...ready, device: 'wasm' }, true)).toBe(
      'Ready · runs on your CPU (slower)',
    );
    expect(localDetail(ready, false)).toBe('Downloaded · turned off');
  });

  it('shows the error message when loading failed', () => {
    expect(localDetail({ ...base, phase: 'error', error: 'Network lost.' }, true)).toBe(
      'Network lost.',
    );
  });
});
