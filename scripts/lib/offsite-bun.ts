/**
 * NEXORA — ObjectStore backed by Bun's built-in S3 client (no dependency).
 * Only usable under Bun. Config must already be validated by loadOffsiteConfig.
 */
import type { ObjectStore, OffsiteConfig } from "./offsite";

interface BunS3File {
  exists(): Promise<boolean>;
  arrayBuffer(): Promise<ArrayBuffer>;
}
interface BunS3Client {
  write(key: string, data: Uint8Array): Promise<number>;
  size(key: string): Promise<number>;
  file(key: string): BunS3File;
  list(input?: { prefix?: string; maxKeys?: number; startAfter?: string }): Promise<{
    contents?: { key: string }[];
    isTruncated?: boolean;
  }>;
}

export function bunObjectStore(config: OffsiteConfig): ObjectStore {
  const bun = (globalThis as unknown as { Bun?: { S3Client?: new (o: Record<string, string>) => BunS3Client } }).Bun;
  if (!bun?.S3Client) throw new Error("Bun.S3Client is not available — run with Bun >= 1.2");
  const client = new bun.S3Client({
    accessKeyId: config.accessKeyId,
    secretAccessKey: config.secretAccessKey,
    endpoint: config.endpoint,
    bucket: config.bucket,
    region: config.region,
  });
  return {
    async put(key, data) {
      await client.write(key, data);
    },
    async size(key) {
      const f = client.file(key);
      if (!(await f.exists())) return null;
      return client.size(key);
    },
    async list(prefix) {
      const keys: string[] = [];
      let startAfter: string | undefined;
      for (;;) {
        const page = await client.list({ prefix, startAfter });
        const batch = (page.contents ?? []).map((c) => c.key);
        keys.push(...batch);
        if (!page.isTruncated || batch.length === 0) break;
        startAfter = batch[batch.length - 1];
      }
      return keys;
    },
    async get(key) {
      return new Uint8Array(await client.file(key).arrayBuffer());
    },
  };
}
