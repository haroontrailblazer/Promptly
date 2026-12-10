import { COMPONENT_LABELS } from '../scorer';
import type { Component } from '../shared/types';

export type Band = 'good' | 'mid' | 'low';

export function bandOf(score: number): { band: Band; label: string } {
  if (score >= 80) return { band: 'good', label: 'Strong' };
  if (score >= 50) return { band: 'mid', label: 'Okay' };
  return { band: 'low', label: 'Weak' };
}

/** The score a rewrite earns, shown only when it actually helps. */
export function scoreLift(before: number, after: number): { before: number; after: number } | null {
  return after > before ? { before, after } : null;
}

/** One line under the score: the two weakest areas, or a clean bill. */
export function breakdownHint(components: Record<Component, number>, overall: number): string {
  if (overall >= 80) return 'Strong prompt. Nothing urgent to fix.';
  const [a, b] = (Object.entries(components) as [Component, number][])
    .sort((x, y) => x[1] - y[1])
    .map(([key]) => COMPONENT_LABELS[key]);
  return `Work on ${a} and ${b} to reach 80.`;
}
