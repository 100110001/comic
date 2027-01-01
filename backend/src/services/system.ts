import { infrastructureSnapshot } from "./dashboard.ts";
import { requestSnapshot } from "./request-monitor.ts";

import type { Dashboard } from "../contracts/monitor.ts";
export async function dashboardSnapshot(): Promise<Dashboard> {
  const infrastructure = await infrastructureSnapshot();
  return {
    timestamp: new Date().toISOString(),
    infrastructure,
    traffic: requestSnapshot(),
  };
}
