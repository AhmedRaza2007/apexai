// Provider Circuit Breaker (Phase 4)
// Prevents cascading latency spikes when an upstream provider repeatedly fails or rate-limits.

export type CircuitHealth = 'closed' | 'open' | 'half_open';

export interface ProviderCircuitState {
  provider: string;
  state: CircuitHealth;
  consecutiveFailures: number;
  lastFailureReason?: string;
  openedAt?: number;
  cooldownUntil?: number;
}

const FAILURE_THRESHOLD = 3;
const COOLDOWN_MS = 60_000;

const circuits = new Map<string, ProviderCircuitState>();

export function isProviderCircuitOpen(provider: string, nowMs: number = Date.now()): boolean {
  if (provider === 'native') return false;
  const entry = circuits.get(provider);
  if (!entry || entry.state === 'closed') return false;

  if (entry.state === 'open') {
    if (entry.cooldownUntil && nowMs >= entry.cooldownUntil) {
      entry.state = 'half_open';
      return false;
    }
    return true;
  }

  return false;
}

export function recordProviderSuccess(provider: string): void {
  if (provider === 'native') return;
  circuits.set(provider, {
    provider,
    state: 'closed',
    consecutiveFailures: 0,
  });
}

export function recordProviderFailure(
  provider: string,
  reason: string,
  nowMs: number = Date.now()
): ProviderCircuitState {
  if (provider === 'native') {
    return { provider, state: 'closed', consecutiveFailures: 0 };
  }

  const prev = circuits.get(provider);
  const failures = (prev?.consecutiveFailures || 0) + 1;
  const shouldOpen = failures >= FAILURE_THRESHOLD;

  const next: ProviderCircuitState = {
    provider,
    state: shouldOpen ? 'open' : 'closed',
    consecutiveFailures: failures,
    lastFailureReason: reason.slice(0, 180),
    openedAt: shouldOpen ? nowMs : prev?.openedAt,
    cooldownUntil: shouldOpen ? nowMs + COOLDOWN_MS : undefined,
  };

  circuits.set(provider, next);
  return next;
}

export function getProviderCircuitStates(nowMs: number = Date.now()): ProviderCircuitState[] {
  const out: ProviderCircuitState[] = [];
  for (const state of circuits.values()) {
    // Trigger half-open transition read cleanly
    isProviderCircuitOpen(state.provider, nowMs);
    out.push({ ...state });
  }
  return out;
}

export function resetProviderCircuits(): void {
  circuits.clear();
}
