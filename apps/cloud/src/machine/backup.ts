// The long-term copy of a machine's workspace: one compressed archive in R2, written and read with tar inside
// the machine. Nothing here needs a helper in the image beyond tar and zstd.

export type BackupRecord = { key: string; size: number };

/** R2 takes a stream of unknown length only in parts. Every part but the last must be the same size. */
export const PART_BYTES = 16 * 1024 * 1024;

type Uploads = Pick<R2Bucket, "createMultipartUpload">;

/** Streams bytes into one R2 object, however many there are, holding at most one part in memory. */
export async function streamToR2(bucket: Uploads, key: string, stream: ReadableStream<Uint8Array>, part = PART_BYTES): Promise<number> {
  const upload = await bucket.createMultipartUpload(key);
  const parts: R2UploadedPart[] = [];
  let buffer = new Uint8Array(part);
  let used = 0;
  let size = 0;
  try {
    const reader = stream.getReader();
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      let at = 0;
      while (at < value.length) {
        const n = Math.min(part - used, value.length - at);
        buffer.set(value.subarray(at, at + n), used);
        used += n;
        at += n;
        size += n;
        if (used === part) {
          parts.push(await upload.uploadPart(parts.length + 1, buffer));
          buffer = new Uint8Array(part);
          used = 0;
        }
      }
    }
    // An empty archive is still an object: R2 needs at least one part.
    if (used > 0 || parts.length === 0) parts.push(await upload.uploadPart(parts.length + 1, buffer.subarray(0, used)));
    await upload.complete(parts);
    return size;
  } catch (cause) {
    await upload.abort().catch(() => undefined);
    throw cause;
  }
}

/** The tar command that writes a folder to standard output, leaving out what is not worth keeping. */
export const archiveCommand = (dir: string, exclude: string[]): string[] => ["tar", "--zstd", "-cf", "-", ...exclude.map((e) => `--exclude=${e}`), "-C", dir, "."];
/** The tar command that unpacks standard input over a folder. */
export const unpackCommand = (dir: string): string[] => ["tar", "--zstd", "-xf", "-", "-C", dir];
