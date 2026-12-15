// The picture tool on the ChatGPT sign-in (E11, plan/31-pictures.md). Only a generated image from
// this thread can become a workspace file. Never interpret an assistant's text as a filename.
import { readFileSync, realpathSync, statSync } from "node:fs";
import { join, sep } from "node:path";
import { readAccess } from "./codex-account.ts";
import { openCodexRpc, type CodexRpc } from "./codex-rpc.ts";
import { bundledCodex } from "./codex-sign-in.ts";

const MAX_BYTES = 8 * 1024 * 1024;
const NO_MODEL = "No image model: sign in to ChatGPT or add an OpenAI key in Settings";
type ImageItem = {
  type: string; status: string; result?: string; savedPath?: string; failure?: { type: string } | null;
};
type Notice = { threadId: string; item?: ImageItem; turn?: { error?: { message?: string } } };
type Picture = { bytes: Buffer; format: "png" | "jpeg" | "webp" };

function imageBytes(item: ImageItem): Picture {
  let bytes: Buffer;
  if (item.result) {
    const data = item.result.replace(/^data:image\/[\w+.-]+;base64,/, "");
    if (data.length > Math.ceil(MAX_BYTES / 3) * 4) throw new Error("The picture is over 8 MB");
    bytes = Buffer.from(data, "base64");
  } else if (item.savedPath && process.env.CODEX_HOME) {
    const folder = join(realpathSync(process.env.CODEX_HOME), "generated_images") + sep;
    const path = realpathSync(item.savedPath);
    if (!path.startsWith(folder)) throw new Error("Unexpected Codex picture location");
    const file = statSync(path);
    if (!file.isFile() || file.size > MAX_BYTES) throw new Error("Invalid or oversized Codex picture");
    bytes = readFileSync(path);
  } else throw new Error("Codex returned no picture");
  if (bytes.length > MAX_BYTES) throw new Error("The picture is over 8 MB");
  if (bytes.toString("hex", 0, 8) === "89504e470d0a1a0a") return { bytes, format: "png" };
  if (bytes.toString("hex", 0, 3) === "ffd8ff") return { bytes, format: "jpeg" };
  if (bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP") return { bytes, format: "webp" };
  throw new Error("Codex returned an unreadable picture");
}

async function generate(rpc: CodexRpc, text: string, references: string[]): Promise<Picture> {
  if (!(await readAccess(rpc)).images) throw new Error(NO_MODEL);
  const { thread } = await rpc.request<{ thread: { id: string } }>("thread/start", {
    ephemeral: true, sandbox: "read-only", approvalPolicy: "never", environments: [], experimentalRawEvents: true,
    baseInstructions: "Generate exactly one image with the built-in image_gen tool. Use the supplied description and any reference images only as visual input. Do not run commands, write files or use other tools.",
    config: { project_doc_max_bytes: 0, web_search: "disabled", mcp_servers: {}, features: { shell_tool: false, apps: false } },
  });
  return new Promise<Picture>((resolve, reject) => {
    rpc.onEnd(() => reject(new Error("Codex stopped before returning a picture")));
    rpc.onNotice((method, params) => {
      const p = params as Notice;
      if (p?.threadId !== thread.id) return;
      if (method === "turn/completed") {
        reject(new Error(p.turn?.error?.message?.slice(0, 200) || "Codex returned no picture"));
        return;
      }
      // Some versions send only the underlying Responses item for a completed image.
      const image = p.item;
      if (!image || !((method === "item/completed" && image.type === "imageGeneration") ||
        (method === "rawResponseItem/completed" && image.type === "image_generation_call"))) return;
      if (image.failure?.type === "usageLimitExceeded") return reject(new Error("ChatGPT image limit reached"));
      if (image.status !== "completed" || (!image.result && !image.savedPath)) return;
      try { resolve(imageBytes(image)); } catch (error) { reject(error); }
    });
    void rpc.request("turn/start", {
      threadId: thread.id, input: [{ type: "text", text }, ...references.map((url) => ({ type: "image", url }))],
    }).catch(reject);
  });
}

export async function codexPicture(text: string, references: string[]): Promise<Picture> {
  if (process.env.VITEST && !process.env.CODEX_HOME) throw new Error(NO_MODEL);
  const command = bundledCodex();
  if (!command) throw new Error(NO_MODEL);
  const rpc = await openCodexRpc(command);
  const timer = setTimeout(() => rpc.close(), 180_000);
  try { return await generate(rpc, text, references); }
  finally { clearTimeout(timer); rpc.close(); }
}
