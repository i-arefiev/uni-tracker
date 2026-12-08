import { Check, Plus, Tag as TagIcon, X } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useCreateTag, useTags, useUpdateApplication } from '@/api/hooks';
import type { TagColor, TagRef } from '@/api/types';
import { useToast } from '@/components/ui/toast';
import { cn } from '@/lib/utils';

export const TAG_COLORS: TagColor[] = [
  'gray',
  'red',
  'orange',
  'amber',
  'green',
  'teal',
  'blue',
  'indigo',
  'violet',
  'pink',
];

/** Literal class names so Tailwind can see them. */
export const TAG_STYLE: Record<TagColor, { chip: string; dot: string }> = {
  gray: { chip: 'bg-zinc-100 text-zinc-700 ring-zinc-200', dot: 'bg-zinc-400' },
  red: { chip: 'bg-red-50 text-red-700 ring-red-200', dot: 'bg-red-500' },
  orange: { chip: 'bg-orange-50 text-orange-700 ring-orange-200', dot: 'bg-orange-500' },
  amber: { chip: 'bg-amber-50 text-amber-800 ring-amber-200', dot: 'bg-amber-500' },
  green: { chip: 'bg-emerald-50 text-emerald-700 ring-emerald-200', dot: 'bg-emerald-500' },
  teal: { chip: 'bg-teal-50 text-teal-700 ring-teal-200', dot: 'bg-teal-500' },
  blue: { chip: 'bg-sky-50 text-sky-700 ring-sky-200', dot: 'bg-sky-500' },
  indigo: { chip: 'bg-indigo-50 text-indigo-700 ring-indigo-200', dot: 'bg-indigo-500' },
  violet: { chip: 'bg-violet-50 text-violet-700 ring-violet-200', dot: 'bg-violet-500' },
  pink: { chip: 'bg-pink-50 text-pink-700 ring-pink-200', dot: 'bg-pink-500' },
};

export function TagChip({
  tag,
  onRemove,
  className,
}: {
  tag: TagRef;
  onRemove?: () => void;
  className?: string;
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset',
        TAG_STYLE[tag.color].chip,
        className,
      )}
    >
      {tag.name}
      {onRemove && (
        <button
          type="button"
          onClick={onRemove}
          className="-mr-0.5 rounded-full p-0.5 opacity-60 hover:opacity-100"
          aria-label={`Remove tag ${tag.name}`}
        >
          <X className="h-3 w-3" />
        </button>
      )}
    </span>
  );
}

export function TagList({ tags, className }: { tags: TagRef[]; className?: string }) {
  if (tags.length === 0) return null;
  return (
    <span className={cn('inline-flex flex-wrap gap-1', className)}>
      {tags.map((t) => (
        <TagChip key={t.id} tag={t} />
      ))}
    </span>
  );
}

/** Tags of one application, with a popover to toggle existing tags or create new ones. */
export function TagPicker({ applicationId, value }: { applicationId: string; value: TagRef[] }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [color, setColor] = useState<TagColor>('blue');
  const tags = useTags();
  const createTag = useCreateTag();
  const update = useUpdateApplication();
  const toast = useToast();
  const ref = useRef<HTMLDivElement>(null);
  const selected = new Set(value.map((t) => t.id));

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const save = (ids: string[]) =>
    update.mutate(
      { id: applicationId, tagIds: ids },
      { onError: (err) => toast(err.message, 'error') },
    );

  const toggle = (id: string) =>
    save(selected.has(id) ? [...selected].filter((x) => x !== id) : [...selected, id]);

  const onCreate = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    createTag.mutate(
      { name: trimmed, color },
      {
        onSuccess: (tag) => {
          setName('');
          save([...selected, tag.id]);
        },
        onError: (err) => toast(err.message, 'error'),
      },
    );
  };

  return (
    <div className="flex flex-wrap items-center gap-1.5" ref={ref}>
      {value.map((t) => (
        <TagChip key={t.id} tag={t} onRemove={() => toggle(t.id)} />
      ))}
      <div className="relative">
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          className="inline-flex items-center gap-1 rounded-full border border-dashed border-zinc-300 px-2 py-0.5 text-xs text-zinc-600 hover:border-zinc-400 hover:bg-zinc-50"
          aria-expanded={open}
        >
          <TagIcon className="h-3 w-3" /> {value.length ? 'Edit tags' : 'Add tag'}
        </button>
        {open && (
          <div className="absolute left-0 z-20 mt-1 w-64 rounded-lg border border-zinc-200 bg-white p-2 shadow-lg">
            <div className="max-h-56 overflow-y-auto">
              {tags.data?.length === 0 && (
                <p className="px-2 py-1.5 text-xs text-zinc-500">No tags yet. Create one below.</p>
              )}
              {tags.data?.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => toggle(t.id)}
                  disabled={update.isPending}
                  className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-zinc-50"
                >
                  <span className={cn('h-2.5 w-2.5 rounded-full', TAG_STYLE[t.color].dot)} />
                  <span className="flex-1 truncate">{t.name}</span>
                  {selected.has(t.id) && <Check className="h-3.5 w-3.5 text-zinc-900" />}
                </button>
              ))}
            </div>
            <form onSubmit={onCreate} className="mt-2 space-y-2 border-t border-zinc-100 pt-2">
              <div className="flex gap-1">
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="New tag…"
                  maxLength={40}
                  className="h-8 min-w-0 flex-1 rounded-md border border-zinc-200 px-2 text-sm focus:border-zinc-400 focus:outline-none"
                  aria-label="New tag name"
                />
                <button
                  type="submit"
                  disabled={!name.trim() || createTag.isPending}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-md bg-zinc-900 text-white disabled:opacity-40"
                  aria-label="Create tag"
                >
                  <Plus className="h-4 w-4" />
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Tag color">
                {TAG_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    role="radio"
                    aria-checked={color === c}
                    aria-label={c}
                    onClick={() => setColor(c)}
                    className={cn(
                      'h-5 w-5 rounded-full ring-offset-1',
                      TAG_STYLE[c].dot,
                      color === c && 'ring-2 ring-zinc-900',
                    )}
                  />
                ))}
              </div>
            </form>
          </div>
        )}
      </div>
    </div>
  );
}
