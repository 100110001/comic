import { AsyncLocalStorage } from "node:async_hooks";
import { SpanStatusCode } from "@opentelemetry/api";
import type { SpanProcessor } from "@opentelemetry/sdk-trace-base";

interface QueryObservation {
  active: boolean;
  available: boolean;
  attempts: number;
  failed: number;
  pending: number;
  elapsedMs: number;
}

const context = new AsyncLocalStorage<QueryObservation>();
const owners = new WeakMap<object, QueryObservation>();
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

export function runWithQueryObservation(
  observation: QueryObservation,
  work: () => void,
) {
  context.run(observation, work);
}

export function hasActiveQueryObservation() {
  const observation = context.getStore();
  return Boolean(observation?.active && observation.available);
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

// 不保存 span，也不读取名称、属性、事件、resource 或错误消息。
// WeakMap 将结束回调绑定到原请求，不依赖回调执行时的异步上下文。
export const querySpanProcessor: SpanProcessor = {
  onStart(span) {
    const observation = context.getStore();
    if (!observation?.active || !observation.available) return;
    owners.set(span, observation);
    observation.attempts++;
    observation.pending++;
  },
  onEnd(span) {
    const observation = owners.get(span);
    owners.delete(span);
    if (!observation?.active) return;
    observation.pending--;
    if (span.status.code === SpanStatusCode.ERROR) observation.failed++;
    observation.elapsedMs += span.duration[0] * 1000 + span.duration[1] / 1e6;
  },
  // 没有导出队列、网络或定时器，不增加停机等待预算。
  forceFlush: () => Promise.resolve(),
  shutdown: () => Promise.resolve(),
};
