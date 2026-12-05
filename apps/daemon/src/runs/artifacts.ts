// The files table is the catalog, including pre-migration files. Only evidenced locations and shares resolve.
import type { BubbleAttachment, LibraryFile } from "@egg/schema";
import type { Services } from "../services.ts";

type FileRow = BubbleAttachment & { at: string; cloud_key: string | null; source: string };
export function helperFiles(s: Services, helper: string, thread = ""): FileRow[] {
  return s.egg.db.all<FileRow>(`SELECT f.*, a.cloud_key FROM files f LEFT JOIN artifact_origins a ON a.file=f.id
    WHERE f.source IN (?,?) OR EXISTS (
      SELECT 1 FROM stage s JOIN json_each(s.json,'$.attachments') a WHERE s.kind='bubble' AND json_extract(a.value,'$.id')=f.id AND
      (s.thread=? OR EXISTS (SELECT 1 FROM talks t,json_each(t.members) m WHERE t.id=s.thread AND m.value=?)))
    ORDER BY f.at DESC,f.rowid DESC`, helper, "hatchling:" + helper, thread, helper);
}
export async function helperLibrary(s: Services, helper: string): Promise<{files: LibraryFile[]}> {
  const files = helperFiles(s, helper);
  const imported = new Set(files.map(f => f.cloud_key));
  const localIds = new Set(files.map(f => f.id));
  const remote = s.cloud.connected ? await s.cloud.call<{files: LibraryFile[]}>("GET", `/h/${helper}/library`).catch(error => {
    if (!files.length) throw error;
    return { files: [] };
  }) : { files: [] };
  return { files: [...files.map(f => ({ local: true, id: f.id, key: f.cloud_key ?? f.id, at: f.at, size: f.size, name: f.name, mime: f.mime })),
    ...remote.files.filter(f => f.id ? !localIds.has(f.id) : !imported.has(f.key))].sort((a,b) => String(b.at).localeCompare(String(a.at))) };
}
