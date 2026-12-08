import type { FastifyRequest } from 'fastify';
import { HttpError } from '../lib/errors.js';
import { resolveFileType, sanitizeOriginalName, ALLOWED_EXTENSIONS } from './file-types.js';
import type { StorageService } from './storage.js';

export interface SavedUpload {
  storedName: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
}

export interface ParsedMultipart {
  fields: Record<string, string>;
  files: SavedUpload[];
}

/**
 * Streams every file part of a multipart request to disk, validating extension,
 * declared MIME type, magic bytes and size. On any failure all files written by
 * this request are removed again and an HttpError is thrown.
 */
export async function parseMultipartUpload(
  request: FastifyRequest,
  storage: StorageService,
  maxFileSizeMb: number,
): Promise<ParsedMultipart> {
  if (!request.isMultipart()) {
    throw new HttpError(415, 'Expected a multipart/form-data request', 'UNSUPPORTED_MEDIA_TYPE');
  }

  const fields: Record<string, string> = {};
  const files: SavedUpload[] = [];

  try {
    for await (const part of request.parts()) {
      if (part.type === 'field') {
        if (typeof part.value === 'string') fields[part.fieldname] = part.value;
        continue;
      }

      const originalName = sanitizeOriginalName(part.filename ?? '');
      const resolved = resolveFileType(originalName, part.mimetype);
      if (!resolved.ok) {
        part.file.resume(); // drain the stream so the request can finish
        throw new HttpError(
          415,
          `${resolved.reason}. Allowed: ${ALLOWED_EXTENSIONS.map((e) => `.${e}`).join(', ')}`,
          'INVALID_FILE_TYPE',
        );
      }

      const { storedName, sizeBytes } = await storage.write(part.file, resolved.ext);
      const saved: SavedUpload = {
        storedName,
        originalName,
        mimeType: resolved.type.mime,
        sizeBytes,
      };
      files.push(saved);

      if (part.file.truncated) {
        throw new HttpError(
          413,
          `"${originalName}" exceeds the maximum file size of ${maxFileSizeMb} MB`,
          'FILE_TOO_LARGE',
        );
      }
      if (sizeBytes === 0) {
        throw new HttpError(400, `"${originalName}" is empty`, 'EMPTY_FILE');
      }
      const header = await storage.readHeader(storedName);
      if (!resolved.type.matchesHeader(header)) {
        throw new HttpError(
          415,
          `The content of "${originalName}" does not match its .${resolved.ext} extension`,
          'INVALID_FILE_CONTENT',
        );
      }
    }
  } catch (err) {
    await storage.removeMany(files.map((f) => f.storedName));
    throw err;
  }

  return { fields, files };
}
