import type { ImportPreview, SelectedImport } from "./comic-import.ts";
import type { MaintenanceInput } from "../utils/maintenance-input.ts";
import type { ApiResponse } from "../utils/response.ts";
import type {
  HealthResult,
  MaintenanceJobBase,
  SyncResult,
  MissingPreviewResult,
  OrganizePreviewResult,
  ChapterOrderResult,
} from "./maintenance-result.ts";
export type {
  MaintenanceInput,
  ApiResponse,
  HealthResult,
  MaintenanceJobBase,
  SyncResult,
  MissingPreviewResult,
  OrganizePreviewResult,
  ChapterOrderResult,
};
export interface MaintenanceResults {
  "preview-import": ImportPreview;
  "import-selected": SelectedImport;
  "library-health": HealthResult;
  "preview-missing": MissingPreviewResult;
  "preview-organize": OrganizePreviewResult;
  sync: SyncResult;
  "fix-chapter-order": ChapterOrderResult;
}
export interface MaintenanceHeaders {
  Authorization: `Bearer ${string}`;
}
export type MaintenanceSummary = MaintenanceJobBase & {
  operation: keyof MaintenanceResults;
};
export type MaintenanceJob = {
  [K in keyof MaintenanceResults]: MaintenanceJobBase & {
    operation: K;
    result: MaintenanceResults[K] | null;
  };
}[keyof MaintenanceResults];
