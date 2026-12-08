/**
 * Allow-list of uploadable file types. A file is accepted only when its extension,
 * the client-declared MIME type AND its leading "magic" bytes all agree.
 */
export interface AllowedFileType {
  /** Canonical MIME type stored in the DB and sent on download. */
  mime: string;
  /** MIME types browsers commonly declare for this extension. */
  acceptedMimes: string[];
  /** Whether the file may be rendered inline in the browser (preview). */
  inlinePreview: boolean;
  /** Returns true when the file header matches the type. */
  matchesHeader: (header: Buffer) => boolean;
}

const startsWith = (header: Buffer, bytes: number[]) =>
  header.length >= bytes.length && bytes.every((b, i) => header[i] === b);

const PDF = [0x25, 0x50, 0x44, 0x46, 0x2d]; // %PDF-
const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const JPEG = [0xff, 0xd8, 0xff];
const ZIP = [0x50, 0x4b, 0x03, 0x04]; // DOCX is a ZIP container

const isPlainText = (header: Buffer) => !header.includes(0x00);

const jpeg: AllowedFileType = {
  mime: 'image/jpeg',
  acceptedMimes: ['image/jpeg', 'image/jpg', 'image/pjpeg'],
  inlinePreview: true,
  matchesHeader: (h) => startsWith(h, JPEG),
};

export const ALLOWED_FILE_TYPES: Record<string, AllowedFileType> = {
  pdf: {
    mime: 'application/pdf',
    acceptedMimes: ['application/pdf', 'application/x-pdf'],
    inlinePreview: true,
    matchesHeader: (h) => startsWith(h, PDF),
  },
  docx: {
    mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    acceptedMimes: [
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      // Some browsers/OSes report DOCX generically.
      'application/octet-stream',
      'application/zip',
    ],
    inlinePreview: false,
    matchesHeader: (h) => startsWith(h, ZIP),
  },
  png: {
    mime: 'image/png',
    acceptedMimes: ['image/png'],
    inlinePreview: true,
    matchesHeader: (h) => startsWith(h, PNG),
  },
  jpg: jpeg,
  jpeg,
  txt: {
    mime: 'text/plain',
    acceptedMimes: ['text/plain'],
    inlinePreview: false,
    matchesHeader: isPlainText,
  },
};

export const ALLOWED_EXTENSIONS = Object.keys(ALLOWED_FILE_TYPES);

/** Lower-cased extension without the dot, or '' when there is none. */
export function getExtension(filename: string): string {
  const base = filename.split(/[\\/]/).pop() ?? '';
  const idx = base.lastIndexOf('.');
  return idx > 0 ? base.slice(idx + 1).toLowerCase() : '';
}

export function resolveFileType(filename: string, declaredMime: string) {
  const ext = getExtension(filename);
  const type = ALLOWED_FILE_TYPES[ext];
  if (!type) return { ok: false as const, reason: `File type ".${ext || '?'}" is not allowed` };
  const mime = declaredMime.split(';')[0]!.trim().toLowerCase();
  if (!type.acceptedMimes.includes(mime)) {
    return { ok: false as const, reason: `MIME type "${mime}" does not match ".${ext}"` };
  }
  return { ok: true as const, ext, type };
}

export function isInlinePreviewable(mime: string): boolean {
  return Object.values(ALLOWED_FILE_TYPES).some((t) => t.mime === mime && t.inlinePreview);
}

/** Strips path components and control characters from a user-supplied filename. */
export function sanitizeOriginalName(name: string): string {
  const base = (name.split(/[\\/]/).pop() ?? '')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .trim();
  const safe = base || 'file';
  if (safe.length <= 255) return safe;
  const ext = getExtension(safe);
  return ext ? `${safe.slice(0, 250 - ext.length)}.${ext}` : safe.slice(0, 255);
}

/** Builds an RFC 6266 / RFC 5987 Content-Disposition header that is safe for any filename. */
export function contentDisposition(type: 'inline' | 'attachment', filename: string): string {
  const fallback = filename.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_');
  const encoded = encodeURIComponent(filename).replace(
    /['()*]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
  );
  return `${type}; filename="${fallback}"; filename*=UTF-8''${encoded}`;
}
