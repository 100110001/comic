import { MySQL2Instrumentation } from "@opentelemetry/instrumentation-mysql2";
import {
  BasicTracerProvider,
  SamplingDecision,
} from "@opentelemetry/sdk-trace-base";
import {
  enableQueryObservation,
  hasActiveQueryObservation,
  querySpanProcessor,
} from "./utils/query-observation";

// 必须先于 app/db/mysql2 加载；不注册全局 provider，不启用远程导出。
try {
  const provider = new BasicTracerProvider({
    sampler: {
      shouldSample: () => ({
        decision: hasActiveQueryObservation()
          ? SamplingDecision.RECORD_AND_SAMPLED
          : SamplingDecision.NOT_RECORD,
      }),
      toString: () => "ActiveRequestOnly",
    },
    spanLimits: {
      attributeCountLimit: 0,
      eventCountLimit: 0,
      linkCountLimit: 0,
    },
    spanProcessors: [querySpanProcessor],
  });
  const instrumentation = new MySQL2Instrumentation({
    enabled: false,
    maskStatement: true,
    maskStatementHook: () => "[redacted]",
    addSqlCommenterCommentToQueries: false,
  });
  instrumentation.setTracerProvider(provider);
  instrumentation.enable();
  enableQueryObservation();
} catch {
  // 固定提示不包含第三方异常或配置，观测初始化失败不阻止服务启动。
  console.warn("[Telemetry] 数据库调用观测初始化失败，统计不可用。");
}
