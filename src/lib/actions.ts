import { open, save } from "@tauri-apps/plugin-dialog";
import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import { api, type ImportResult } from "./api";
import { localDate } from "./format";

const json = [{ name: "JSON", extensions: ["json"] }];

export async function pickAndImport(): Promise<ImportResult | null> {
  const path = await open({ multiple: false, directory: false, filters: json, title: "Import plan JSON" });
  if (!path || Array.isArray(path)) return null;
  return api.importPlan(path);
}

export async function saveBundled(name: "sample" | "schema") {
  const path = await save({ defaultPath: name === "sample" ? "sample-plan.json" : "plan.schema.json", filters: json });
  if (!path) return false;
  await api.writeBundled(name, path);
  return true;
}

export async function copyPrompt() {
  await writeText(await api.llmPrompt());
}

export async function exportBackup() {
  const path = await save({ defaultPath: `studybell-backup-${localDate()}.json`, filters: json });
  if (!path) return false;
  await api.exportBackup(path);
  return true;
}

export async function pickBackup() {
  const path = await open({ multiple: false, directory: false, filters: json, title: "Restore backup" });
  return !path || Array.isArray(path) ? null : path;
}

export async function exportReport(slug: string) {
  const path = await save({ defaultPath: `${slug}-progress-${localDate()}.md`, filters: [{ name: "Markdown", extensions: ["md"] }] });
  if (!path) return false;
  await api.exportReport(path);
  return true;
}
