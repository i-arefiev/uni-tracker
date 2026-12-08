import { FolderOpen, MessageSquare, Upload } from 'lucide-react';
import { useState } from 'react';
import {
  useDeleteDocument,
  useDocuments,
  useUpdateDocument,
  useUploadDocuments,
} from '@/api/hooks';
import type { ApplicationDocument, DocumentCategory, DocumentFile } from '@/api/types';
import { DocumentActions, FileIcon } from '@/components/document-actions';
import { DropZone, SelectedFiles } from '@/components/file-picker';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { useConfirm } from '@/components/ui/confirm';
import { Select } from '@/components/ui/input';
import { EmptyState, ErrorMessage, PageLoader } from '@/components/ui/misc';
import { useToast } from '@/components/ui/toast';
import { CATEGORY_LABEL, DOCUMENT_CATEGORIES } from '@/lib/constants';
import { cn, formatBytes, formatDateTime, formatLocalDate } from '@/lib/utils';

type SourceFilter = 'all' | 'direct' | 'comment';

export function DocumentsTab({
  applicationId,
  onPreview,
  onShowComment,
}: {
  applicationId: string;
  onPreview: (d: DocumentFile) => void;
  onShowComment: (commentId: string) => void;
}) {
  const documents = useDocuments(applicationId);
  const upload = useUploadDocuments(applicationId);
  const updateDoc = useUpdateDocument(applicationId);
  const removeDoc = useDeleteDocument(applicationId);
  const confirm = useConfirm();
  const toast = useToast();

  const [files, setFiles] = useState<File[]>([]);
  const [category, setCategory] = useState<DocumentCategory>('OTHER');
  const [source, setSource] = useState<SourceFilter>('all');
  const [categoryFilter, setCategoryFilter] = useState<DocumentCategory | ''>('');

  const all = documents.data ?? [];
  const list = all.filter(
    (d) =>
      (source === 'all' || d.source === source) &&
      (!categoryFilter || d.category === categoryFilter),
  );

  const onUpload = () =>
    upload.mutate(
      { files, category },
      {
        onSuccess: (docs) => {
          toast(`${docs.length} file${docs.length === 1 ? '' : 's'} uploaded`);
          setFiles([]);
        },
        onError: (err) => toast(err.message, 'error'),
      },
    );

  const onDelete = async (doc: DocumentFile) => {
    const ok = await confirm({
      title: `Delete ${doc.originalName}?`,
      description: doc.commentId
        ? 'This file is attached to a comment. It will be removed from the comment and deleted permanently.'
        : 'The file will be permanently deleted.',
      confirmLabel: 'Delete file',
      destructive: true,
    });
    if (ok) removeDoc.mutate(doc.id, { onSuccess: () => toast('File deleted') });
  };

  return (
    <div className="space-y-4">
      <Card className="p-4">
        <DropZone files={files} onChange={setFiles} onError={(m) => toast(m, 'error')} />
        {files.length > 0 && (
          <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <SelectedFiles
              files={files}
              onRemove={(i) => setFiles((f) => f.filter((_, j) => j !== i))}
            />
            <div className="flex shrink-0 items-center gap-2">
              <Select
                value={category}
                onChange={(e) => setCategory(e.target.value as DocumentCategory)}
                className="w-auto"
                aria-label="Category"
              >
                {DOCUMENT_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {CATEGORY_LABEL[c]}
                  </option>
                ))}
              </Select>
              <Button onClick={onUpload} loading={upload.isPending}>
                <Upload className="h-4 w-4" /> Upload{' '}
                {files.length > 1 ? `${files.length} files` : ''}
              </Button>
            </div>
          </div>
        )}
      </Card>

      <div className="flex flex-wrap items-center gap-2">
        <Select
          value={source}
          onChange={(e) => setSource(e.target.value as SourceFilter)}
          className="w-auto"
          aria-label="Source"
        >
          <option value="all">All sources ({all.length})</option>
          <option value="direct">
            Direct uploads ({all.filter((d) => d.source === 'direct').length})
          </option>
          <option value="comment">
            From comments ({all.filter((d) => d.source === 'comment').length})
          </option>
        </Select>
        <Select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value as DocumentCategory | '')}
          className="w-auto"
          aria-label="Category filter"
        >
          <option value="">All categories</option>
          {DOCUMENT_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {CATEGORY_LABEL[c]}
            </option>
          ))}
        </Select>
      </div>

      <ErrorMessage error={documents.error} />
      {documents.isLoading ? (
        <PageLoader />
      ) : list.length === 0 ? (
        <EmptyState
          icon={<FolderOpen className="h-7 w-7" />}
          title={all.length === 0 ? 'No documents yet' : 'No documents match these filters'}
          description={
            all.length === 0
              ? 'Upload files here, or attach them to a comment in the Activity tab — they all show up in this list.'
              : undefined
          }
        />
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b border-zinc-200 bg-zinc-50/80 text-left text-xs font-medium uppercase tracking-wide text-zinc-500">
                <tr>
                  <th className="px-4 py-2.5">File</th>
                  <th className="px-4 py-2.5">Category</th>
                  <th className="hidden px-4 py-2.5 md:table-cell">Source</th>
                  <th className="hidden px-4 py-2.5 sm:table-cell">Added</th>
                  <th className="px-4 py-2.5 text-right">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {list.map((d) => (
                  <DocumentRow
                    key={d.id}
                    doc={d}
                    onPreview={onPreview}
                    onDelete={(doc) => void onDelete(doc)}
                    onShowComment={onShowComment}
                    onCategoryChange={(c) =>
                      updateDoc.mutate(
                        { id: d.id, category: c },
                        { onError: (err) => toast(err.message, 'error') },
                      )
                    }
                  />
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}

function DocumentRow({
  doc,
  onPreview,
  onDelete,
  onShowComment,
  onCategoryChange,
}: {
  doc: ApplicationDocument;
  onPreview: (d: DocumentFile) => void;
  onDelete: (d: DocumentFile) => void;
  onShowComment: (commentId: string) => void;
  onCategoryChange: (c: DocumentCategory) => void;
}) {
  return (
    <tr className="hover:bg-zinc-50/60">
      <td className="px-4 py-2.5">
        <div className="flex items-center gap-2">
          <FileIcon mimeType={doc.mimeType} />
          <div className="min-w-0">
            <div className="max-w-xs truncate font-medium text-zinc-900" title={doc.originalName}>
              {doc.originalName}
            </div>
            <div className="text-xs text-zinc-400">{formatBytes(doc.sizeBytes)}</div>
          </div>
        </div>
      </td>
      <td className="px-4 py-2.5">
        <Select
          value={doc.category}
          onChange={(e) => onCategoryChange(e.target.value as DocumentCategory)}
          className="h-7 w-auto border-transparent bg-transparent py-0 text-xs shadow-none hover:border-zinc-200"
          aria-label={`Category of ${doc.originalName}`}
        >
          {DOCUMENT_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {CATEGORY_LABEL[c]}
            </option>
          ))}
        </Select>
      </td>
      <td className="hidden px-4 py-2.5 md:table-cell">
        {doc.comment ? (
          <button
            type="button"
            onClick={() => onShowComment(doc.comment!.id)}
            className="group flex max-w-xs items-start gap-1.5 text-left"
            title={doc.comment.excerpt}
          >
            <MessageSquare className="mt-0.5 h-3.5 w-3.5 shrink-0 text-zinc-400" />
            <span className="min-w-0">
              <span className="block text-xs font-medium text-zinc-700 group-hover:underline">
                Comment · {formatLocalDate(doc.comment.createdAt)}
              </span>
              {doc.comment.excerpt && (
                <span className="block truncate text-xs text-zinc-400">{doc.comment.excerpt}</span>
              )}
            </span>
          </button>
        ) : (
          <span className={cn('inline-flex items-center gap-1.5 text-xs text-zinc-600')}>
            <Upload className="h-3.5 w-3.5 text-zinc-400" /> Direct upload
          </span>
        )}
      </td>
      <td className="hidden whitespace-nowrap px-4 py-2.5 text-xs text-zinc-500 sm:table-cell">
        {formatDateTime(doc.createdAt)}
      </td>
      <td className="px-4 py-2.5">
        <div className="flex justify-end">
          <DocumentActions doc={doc} onPreview={onPreview} onDelete={onDelete} />
        </div>
      </td>
    </tr>
  );
}
