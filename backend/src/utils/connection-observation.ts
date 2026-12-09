import { AsyncLocalStorage } from "node:async_hooks";

export interface ConnectionObservation {
  active: boolean;
  attempts: number;
  failed: number;
  pending: number;
  elapsedMs: number;
}

const context = new AsyncLocalStorage<ConnectionObservation>();
const installed = new WeakSet<object>();

export function createConnectionObservation(): ConnectionObservation {
  return { active: true, attempts: 0, failed: 0, pending: 0, elapsedMs: 0 };
}

export function runWithConnectionObservation(
  observation: ConnectionObservation,
  work: () => void,
) {
  context.run(observation, work);
}

export function finishConnectionObservation(
  observation: ConnectionObservation,
) {
  observation.active = false;
  return {
    attempts: observation.attempts,
    failed: observation.failed,
    pending: observation.pending,
    elapsedMs: Math.round(observation.elapsedMs),
  };
}

// 只包装全局 Knex 客户端一次，不增加获取动作，不检查连接或异常内容。
export function observeConnectionAcquisition<T>(client: {
  acquireConnection: () => Promise<T>;
}) {
  if (installed.has(client)) return;
  const original = client.acquireConnection;
  client.acquireConnection = async function () {
    const observation = context.getStore();
    if (!observation?.active) return original.call(this);
    const started = performance.now();
    observation.attempts++;
    observation.pending++;
    try {
      return await original.call(this);
    } catch (error) {
      if (observation.active) observation.failed++;
      throw error;
    } finally {
      // 请求完成/断连后的后台工作不能继续改写已发布明细。
      if (observation.active) {
        observation.pending--;
        observation.elapsedMs += performance.now() - started;
      }
    }
  };
  installed.add(client);
}
