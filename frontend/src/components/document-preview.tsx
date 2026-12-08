import { Download } from 'lucide-react';
import { documentUrl } from '@/api/client';
import type { DocumentFile } from '@/api/types';
import { buttonClasses } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { formatBytes } from '@/lib/utils';

export const isPreviewable = (doc: Pick<DocumentFile, 'mimeType'>) =>
  doc.mimeType === 'application/pdf' || doc.mimeType.startsWith('image/');

export function DocumentPreviewDialog({
  doc,
  onClose,
}: {
  doc: DocumentFile | null;
  onClose: () => void;
}) {
  return (
    <Dialog
      open={doc !== null}
      onClose={onClose}
      title={doc?.originalName ?? ''}
      description={doc ? `${doc.mimeType} · ${formatBytes(doc.sizeBytes)}` : undefined}
      className="max-w-5xl"
      footer={
        doc && (
          <a href={documentUrl(doc.id)} className={buttonClasses('secondary')} download>
            <Download className="h-4 w-4" /> Download
          </a>
        )
      }
    >
      {doc &&
        (doc.mimeType === 'application/pdf' ? (
          <iframe
            src={documentUrl(doc.id, true)}
            title={doc.originalName}
            className="h-[70vh] w-full rounded-md border border-zinc-200"
          />
        ) : doc.mimeType.startsWith('image/') ? (
          <div className="flex justify-center rounded-md bg-zinc-100 p-4">
            <img
              src={documentUrl(doc.id, true)}
              alt={doc.originalName}
              className="max-h-[70vh] object-contain"
            />
          </div>
        ) : (
          <p className="text-sm text-zinc-500">No preview available for this file type.</p>
        ))}
    </Dialog>
  );
}
