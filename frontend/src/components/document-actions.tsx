import { Download, Eye, File, FileImage, FileText, Trash2 } from 'lucide-react';
import { documentUrl } from '@/api/client';
import type { DocumentFile } from '@/api/types';
import { isPreviewable } from '@/components/document-preview';
import { cn, formatBytes } from '@/lib/utils';

export function FileIcon({ mimeType, className }: { mimeType: string; className?: string }) {
  const Icon = mimeType.startsWith('image/')
    ? FileImage
    : mimeType === 'application/pdf' || mimeType === 'text/plain'
      ? FileText
      : File;
  return <Icon className={cn('h-4 w-4 shrink-0 text-zinc-500', className)} />;
}

const iconButton = 'rounded p-1.5 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900';

export function DocumentActions({
  doc,
  onPreview,
  onDelete,
}: {
  doc: DocumentFile;
  onPreview: (doc: DocumentFile) => void;
  onDelete?: (doc: DocumentFile) => void;
}) {
  return (
    <div className="flex items-center gap-0.5">
      {isPreviewable(doc) && (
        <button
          type="button"
          className={iconButton}
          onClick={() => onPreview(doc)}
          title="Preview"
          aria-label={`Preview ${doc.originalName}`}
        >
          <Eye className="h-4 w-4" />
        </button>
      )}
      <a
        href={documentUrl(doc.id)}
        className={iconButton}
        title="Download"
        aria-label={`Download ${doc.originalName}`}
        download
      >
        <Download className="h-4 w-4" />
      </a>
      {onDelete && (
        <button
          type="button"
          className={cn(iconButton, 'hover:text-rose-600')}
          onClick={() => onDelete(doc)}
          title="Delete"
          aria-label={`Delete ${doc.originalName}`}
        >
          <Trash2 className="h-4 w-4" />
        </button>
      )}
    </div>
  );
}

/** Compact attachment chip used inside comments. */
export function AttachmentChip({
  doc,
  onPreview,
  onDelete,
}: {
  doc: DocumentFile;
  onPreview: (doc: DocumentFile) => void;
  onDelete: (doc: DocumentFile) => void;
}) {
  return (
    <div className="flex items-center gap-2 rounded-md border border-zinc-200 bg-white py-1 pl-2.5 pr-1">
      <FileIcon mimeType={doc.mimeType} />
      <button
        type="button"
        onClick={() =>
          isPreviewable(doc) ? onPreview(doc) : window.open(documentUrl(doc.id), '_self')
        }
        className="max-w-56 truncate text-left text-sm text-zinc-800 hover:underline"
        title={doc.originalName}
      >
        {doc.originalName}
      </button>
      <span className="text-xs text-zinc-400">{formatBytes(doc.sizeBytes)}</span>
      <DocumentActions doc={doc} onPreview={onPreview} onDelete={onDelete} />
    </div>
  );
}
