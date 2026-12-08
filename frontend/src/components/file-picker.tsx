import { FileText, Paperclip, UploadCloud, X } from 'lucide-react';
import { useRef, useState, type DragEvent } from 'react';
import { useServerConfig } from '@/api/hooks';
import { ACCEPTED_FILE_TYPES, cn, formatBytes, isAcceptedFile } from '@/lib/utils';

/** Validates picked files client-side (type + size); the server re-validates everything. */
function useFileValidation() {
  const { data: config } = useServerConfig();
  const maxBytes = (config?.maxFileSizeMb ?? 25) * 1024 * 1024;
  const maxFiles = config?.maxFilesPerRequest ?? 10;
  return {
    maxFiles,
    maxFileSizeMb: config?.maxFileSizeMb ?? 25,
    validate(current: File[], incoming: File[]): { files: File[]; error: string | null } {
      let error: string | null = null;
      const accepted: File[] = [];
      for (const file of incoming) {
        if (!isAcceptedFile(file)) {
          error = `"${file.name}" is not an allowed file type (PDF, DOCX, PNG, JPG, TXT).`;
        } else if (file.size > maxBytes) {
          error = `"${file.name}" is larger than ${config?.maxFileSizeMb ?? 25} MB.`;
        } else {
          accepted.push(file);
        }
      }
      const files = [...current, ...accepted];
      if (files.length > maxFiles) {
        return {
          files: files.slice(0, maxFiles),
          error: `You can attach at most ${maxFiles} files at once.`,
        };
      }
      return { files, error };
    },
  };
}

export function SelectedFiles({
  files,
  onRemove,
}: {
  files: File[];
  onRemove: (index: number) => void;
}) {
  if (files.length === 0) return null;
  return (
    <ul className="flex flex-wrap gap-2">
      {files.map((file, i) => (
        <li
          key={`${file.name}-${i}`}
          className="flex items-center gap-1.5 rounded-md border border-zinc-200 bg-zinc-50 py-1 pl-2 pr-1 text-xs"
        >
          <FileText className="h-3.5 w-3.5 text-zinc-500" />
          <span className="max-w-48 truncate" title={file.name}>
            {file.name}
          </span>
          <span className="text-zinc-400">{formatBytes(file.size)}</span>
          <button
            type="button"
            onClick={() => onRemove(i)}
            className="rounded p-0.5 text-zinc-400 hover:bg-zinc-200 hover:text-zinc-700"
            aria-label={`Remove ${file.name}`}
          >
            <X className="h-3 w-3" />
          </button>
        </li>
      ))}
    </ul>
  );
}

/** Compact "Attach files" button for the comment composer. */
export function AttachButton({
  files,
  onChange,
  onError,
}: {
  files: File[];
  onChange: (files: File[]) => void;
  onError: (message: string) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const { validate } = useFileValidation();
  return (
    <>
      <input
        ref={input}
        type="file"
        multiple
        accept={ACCEPTED_FILE_TYPES}
        className="hidden"
        onChange={(e) => {
          const result = validate(files, Array.from(e.target.files ?? []));
          onChange(result.files);
          if (result.error) onError(result.error);
          e.target.value = '';
        }}
      />
      <button
        type="button"
        onClick={() => input.current?.click()}
        className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900"
      >
        <Paperclip className="h-3.5 w-3.5" />
        Attach files
      </button>
    </>
  );
}

/** Drag-and-drop area for the Documents tab. */
export function DropZone({
  files,
  onChange,
  onError,
}: {
  files: File[];
  onChange: (files: File[]) => void;
  onError: (message: string) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const { validate, maxFileSizeMb, maxFiles } = useFileValidation();

  const add = (incoming: File[]) => {
    const result = validate(files, incoming);
    onChange(result.files);
    if (result.error) onError(result.error);
  };

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragging(false);
    add(Array.from(e.dataTransfer.files));
  };

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={onDrop}
      onClick={() => input.current?.click()}
      onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && input.current?.click()}
      role="button"
      tabIndex={0}
      className={cn(
        'flex cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed px-6 py-8 text-center transition-colors',
        dragging
          ? 'border-zinc-900 bg-zinc-50'
          : 'border-zinc-200 hover:border-zinc-300 hover:bg-zinc-50/60',
      )}
    >
      <input
        ref={input}
        type="file"
        multiple
        accept={ACCEPTED_FILE_TYPES}
        className="hidden"
        onChange={(e) => {
          add(Array.from(e.target.files ?? []));
          e.target.value = '';
        }}
      />
      <UploadCloud className="mb-2 h-6 w-6 text-zinc-400" />
      <p className="text-sm font-medium text-zinc-800">Drop files here or click to browse</p>
      <p className="mt-1 text-xs text-zinc-500">
        PDF, DOCX, PNG, JPG or TXT · up to {maxFileSizeMb} MB each · max {maxFiles} files
      </p>
    </div>
  );
}
