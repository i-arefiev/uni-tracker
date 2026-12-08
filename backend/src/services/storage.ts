import { randomUUID } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, open, stat, unlink } from 'node:fs/promises';
import path from 'node:path';
import type { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

const STORED_NAME_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.[a-z0-9]{1,10}$/;

/**
 * Stores uploaded files on local disk under random UUID names.
 * User-supplied names never touch the filesystem, which rules out path traversal
 * and filename collisions.
 */
export class StorageService {
  readonly root: string;

  constructor(uploadDir: string) {
    this.root = path.resolve(uploadDir);
  }

  async init(): Promise<void> {
    await mkdir(this.root, { recursive: true });
  }

  /** Absolute path of a stored file; throws for anything that is not a generated name. */
  resolvePath(storedName: string): string {
    if (!STORED_NAME_RE.test(storedName)) throw new Error('Invalid stored file name');
    const full = path.join(this.root, storedName);
    if (path.dirname(full) !== this.root) throw new Error('Invalid stored file name');
    return full;
  }

  generateName(ext: string): string {
    return `${randomUUID()}.${ext.toLowerCase()}`;
  }

  async write(stream: Readable, ext: string): Promise<{ storedName: string; sizeBytes: number }> {
    const storedName = this.generateName(ext);
    const target = this.resolvePath(storedName);
    try {
      await pipeline(stream, createWriteStream(target, { flags: 'wx', mode: 0o640 }));
    } catch (err) {
      await this.remove(storedName);
      throw err;
    }
    const { size } = await stat(target);
    return { storedName, sizeBytes: size };
  }

  /** Reads up to `length` leading bytes, used for content sniffing. */
  async readHeader(storedName: string, length = 512): Promise<Buffer> {
    const handle = await open(this.resolvePath(storedName), 'r');
    try {
      const buffer = Buffer.alloc(length);
      const { bytesRead } = await handle.read(buffer, 0, length, 0);
      return buffer.subarray(0, bytesRead);
    } finally {
      await handle.close();
    }
  }

  createReadStream(storedName: string) {
    return createReadStream(this.resolvePath(storedName));
  }

  async exists(storedName: string): Promise<boolean> {
    try {
      await stat(this.resolvePath(storedName));
      return true;
    } catch {
      return false;
    }
  }

  /** Deletes a file; missing files are ignored. */
  async remove(storedName: string): Promise<void> {
    try {
      await unlink(this.resolvePath(storedName));
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err;
    }
  }

  /** Best-effort bulk delete; returns the names that could not be removed. */
  async removeMany(storedNames: string[]): Promise<string[]> {
    const results = await Promise.allSettled(storedNames.map((n) => this.remove(n)));
    return storedNames.filter((_, i) => results[i]!.status === 'rejected');
  }
}
