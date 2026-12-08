import { ArrowRightLeft, MessageSquare, MoreHorizontal, Pencil, Send, Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import {
  useComments,
  useCreateComment,
  useDeleteComment,
  useDeleteDocument,
  useUpdateComment,
} from '@/api/hooks';
import type { Comment, DocumentCategory, DocumentFile } from '@/api/types';
import { AttachmentChip } from '@/components/document-actions';
import { AttachButton, SelectedFiles } from '@/components/file-picker';
import { MarkdownView } from '@/components/markdown';
import { Button } from '@/components/ui/button';
import { useConfirm } from '@/components/ui/confirm';
import { Select, Textarea } from '@/components/ui/input';
import { EmptyState, ErrorMessage, PageLoader } from '@/components/ui/misc';
import { useToast } from '@/components/ui/toast';
import { CATEGORY_LABEL, DOCUMENT_CATEGORIES } from '@/lib/constants';
import { formatDateTime } from '@/lib/utils';

export function ActivityFeed({
  applicationId,
  onPreview,
}: {
  applicationId: string;
  onPreview: (d: DocumentFile) => void;
}) {
  const comments = useComments(applicationId);

  return (
    <div className="space-y-4">
      <ErrorMessage error={comments.error} />
      {comments.isLoading ? (
        <PageLoader />
      ) : comments.data?.length === 0 ? (
        <EmptyState
          icon={<MessageSquare className="h-7 w-7" />}
          title="No activity yet"
          description="Log emails, calls, interview notes or progress updates — and attach files to them."
        />
      ) : (
        <ol className="relative space-y-4 border-l border-zinc-200 pl-6">
          {comments.data?.map((c) =>
            c.isSystem ? (
              <SystemEntry key={c.id} comment={c} />
            ) : (
              <CommentItem
                key={c.id}
                comment={c}
                applicationId={applicationId}
                onPreview={onPreview}
              />
            ),
          )}
        </ol>
      )}
      <Composer applicationId={applicationId} />
    </div>
  );
}

/** Automatic entry (e.g. a status change): a single muted line on the timeline. */
function SystemEntry({ comment }: { comment: Comment }) {
  return (
    <li className="relative scroll-mt-24" id={`comment-${comment.id}`}>
      <span className="absolute -left-[33px] top-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-zinc-100 ring-4 ring-zinc-50">
        <ArrowRightLeft className="h-2.5 w-2.5 text-zinc-500" />
      </span>
      <div className="flex flex-wrap items-baseline gap-x-2 text-sm text-zinc-500 [&_p]:m-0 [&_strong]:font-medium [&_strong]:text-zinc-700">
        <MarkdownView source={comment.content} className="prose-p:my-0 text-zinc-500" />
        <time className="text-xs text-zinc-400" dateTime={comment.createdAt}>
          {formatDateTime(comment.createdAt)}
        </time>
      </div>
    </li>
  );
}

function CommentItem({
  comment,
  applicationId,
  onPreview,
}: {
  comment: Comment;
  applicationId: string;
  onPreview: (d: DocumentFile) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [draft, setDraft] = useState(comment.content);
  const update = useUpdateComment(applicationId);
  const remove = useDeleteComment(applicationId);
  const removeDoc = useDeleteDocument(applicationId);
  const confirm = useConfirm();
  const toast = useToast();
  const edited =
    comment.updatedAt !== comment.createdAt &&
    new Date(comment.updatedAt).getTime() - new Date(comment.createdAt).getTime() > 1000;

  const onDelete = async () => {
    setMenuOpen(false);
    const ok = await confirm({
      title: 'Delete comment?',
      description:
        comment.attachments.length > 0
          ? `This also permanently deletes ${comment.attachments.length} attached file(s).`
          : 'This comment will be removed.',
      confirmLabel: 'Delete',
      destructive: true,
    });
    if (!ok) return;
    remove.mutate(comment.id, { onSuccess: () => toast('Comment deleted') });
  };

  const onDeleteDoc = async (doc: DocumentFile) => {
    const ok = await confirm({
      title: `Delete ${doc.originalName}?`,
      description: 'The file will be permanently removed.',
      confirmLabel: 'Delete file',
      destructive: true,
    });
    if (ok) removeDoc.mutate(doc.id, { onSuccess: () => toast('File deleted') });
  };

  return (
    <li className="relative scroll-mt-24 transition-shadow" id={`comment-${comment.id}`}>
      <span className="absolute -left-[31px] top-3 h-3 w-3 rounded-full border-2 border-white bg-zinc-300 ring-1 ring-zinc-200" />
      <div className="rounded-lg border border-zinc-200 bg-white">
        <div className="flex items-center justify-between border-b border-zinc-100 px-4 py-2">
          <time className="text-xs text-zinc-500" dateTime={comment.createdAt}>
            {formatDateTime(comment.createdAt)}
            {edited && <span className="ml-1 text-zinc-400">(edited)</span>}
          </time>
          <div className="relative">
            <button
              type="button"
              onClick={() => setMenuOpen((o) => !o)}
              onBlur={() => setTimeout(() => setMenuOpen(false), 150)}
              className="rounded p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700"
              aria-label="Comment actions"
            >
              <MoreHorizontal className="h-4 w-4" />
            </button>
            {menuOpen && (
              <div className="absolute right-0 z-10 mt-1 w-32 rounded-md border border-zinc-200 bg-white py-1 shadow-lg">
                <button
                  type="button"
                  className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm hover:bg-zinc-50"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    setDraft(comment.content);
                    setEditing(true);
                    setMenuOpen(false);
                  }}
                >
                  <Pencil className="h-3.5 w-3.5" /> Edit
                </button>
                <button
                  type="button"
                  className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm text-rose-600 hover:bg-rose-50"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => void onDelete()}
                >
                  <Trash2 className="h-3.5 w-3.5" /> Delete
                </button>
              </div>
            )}
          </div>
        </div>
        <div className="px-4 py-3">
          {editing ? (
            <div className="space-y-2">
              <Textarea
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                rows={4}
                autoFocus
              />
              <div className="flex justify-end gap-2">
                <Button size="sm" variant="secondary" onClick={() => setEditing(false)}>
                  Cancel
                </Button>
                <Button
                  size="sm"
                  loading={update.isPending}
                  disabled={!draft.trim()}
                  onClick={() =>
                    update.mutate(
                      { id: comment.id, content: draft },
                      { onSuccess: () => setEditing(false) },
                    )
                  }
                >
                  Save
                </Button>
              </div>
            </div>
          ) : comment.content ? (
            <MarkdownView source={comment.content} />
          ) : null}
          {comment.attachments.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-2">
              {comment.attachments.map((doc) => (
                <AttachmentChip
                  key={doc.id}
                  doc={doc}
                  onPreview={onPreview}
                  onDelete={(d) => void onDeleteDoc(d)}
                />
              ))}
            </div>
          )}
        </div>
      </div>
    </li>
  );
}

function Composer({ applicationId }: { applicationId: string }) {
  const [content, setContent] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [category, setCategory] = useState<DocumentCategory>('OTHER');
  const create = useCreateComment(applicationId);
  const toast = useToast();

  const submit = (e?: FormEvent) => {
    e?.preventDefault();
    if (!content.trim() && files.length === 0) return;
    create.mutate(
      { content: content.trim(), files, category },
      {
        onSuccess: () => {
          setContent('');
          setFiles([]);
          setCategory('OTHER');
        },
        onError: (err) => toast(err.message, 'error'),
      },
    );
  };

  return (
    <form
      onSubmit={submit}
      className="rounded-lg border border-zinc-200 bg-white shadow-sm focus-within:border-zinc-400"
    >
      <Textarea
        value={content}
        onChange={(e) => setContent(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) submit();
        }}
        placeholder="Add a note or update… (Markdown supported, ⌘/Ctrl + Enter to post)"
        rows={3}
        className="resize-y border-0 shadow-none focus:ring-0"
        aria-label="New comment"
      />
      {files.length > 0 && (
        <div className="space-y-2 border-t border-zinc-100 px-3 py-2">
          <SelectedFiles
            files={files}
            onRemove={(i) => setFiles((f) => f.filter((_, j) => j !== i))}
          />
          <label className="flex items-center gap-2 text-xs text-zinc-600">
            Category for attached files
            <Select
              value={category}
              onChange={(e) => setCategory(e.target.value as DocumentCategory)}
              className="h-7 w-auto py-0 text-xs"
            >
              {DOCUMENT_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {CATEGORY_LABEL[c]}
                </option>
              ))}
            </Select>
          </label>
        </div>
      )}
      <div className="flex items-center justify-between border-t border-zinc-100 px-2 py-1.5">
        <AttachButton files={files} onChange={setFiles} onError={(m) => toast(m, 'error')} />
        <Button
          type="submit"
          size="sm"
          loading={create.isPending}
          disabled={!content.trim() && files.length === 0}
        >
          <Send className="h-3.5 w-3.5" /> Post
        </Button>
      </div>
    </form>
  );
}
