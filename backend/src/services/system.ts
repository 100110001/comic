import { infrastructureSnapshot } from "./dashboard";
import { requestSnapshot } from "./request-monitor";
import { superResolution } from "./super-resolution";

export async function dashboardSnapshot(): Promise<{
  timestamp: string;
  infrastructure: Awaited<ReturnType<typeof infrastructureSnapshot>>;
  traffic: ReturnType<typeof requestSnapshot>;
  superResolution: ReturnType<typeof superResolution.monitor>;
}> {
  const infrastructure = await infrastructureSnapshot();
  return {
    timestamp: new Date().toISOString(),
    infrastructure,
    traffic: requestSnapshot(),
    superResolution: superResolution.monitor(),
  };
}
