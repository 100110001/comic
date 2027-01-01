import { AsyncLocalStorage } from "node:async_hooks";

interface QueryObservation {
  active: boolean;
  available: boolean;
  attempts: number;
  failed: number;
  pending: number;
  elapsedMs: number;
}

const context = new AsyncLocalStorage<QueryObservation>();
let available = false;

export function enableQueryObservation() {
  available = true;
}

export function createQueryObservation(): QueryObservation {
  return {
    active: true,
    available,
    attempts: 0,
    failed: 0,
    pending: 0,
    elapsedMs: 0,
  };
}

export function runWithQueryObservation<T>(
  observation: QueryObservation,
  work: () => T,
) {
  return context.run(observation, work);
}

export function finishQueryObservation(observation: QueryObservation) {
  observation.active = false;
  return {
    available: observation.available,
    attempts: observation.attempts,
    failed: observation.failed,
    pending: observation.pending,
    elapsedMs: Math.round(observation.elapsedMs),
  };
}

// 仅统计当前请求内的同步调用，不记录 SQL、参数、返回值或异常文本。
export function observeQuery<T>(work: () => T): T {
  const current = context.getStore();
  if (!current?.active || !current.available) return work();
  const started = performance.now();
  current.attempts++;
  current.pending++;
  try {
    return work();
  } catch (error) {
    if (current.active) current.failed++;
    throw error;
  } finally {
    if (current.active) {
      current.pending--;
      current.elapsedMs += performance.now() - started;
    }
  }
}
