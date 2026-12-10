import { infrastructureSnapshot } from "./dashboard";
import { requestSnapshot } from "./request-monitor";
import { superResolution } from "./super-resolution";

import type { Dashboard } from "../contracts/monitor";
export async function dashboardSnapshot(): Promise<Dashboard> {
  const infrastructure = await infrastructureSnapshot();
  return {
    timestamp: new Date().toISOString(),
    infrastructure,
    traffic: requestSnapshot(),
    superResolution: superResolution.monitor(),
  };
}
