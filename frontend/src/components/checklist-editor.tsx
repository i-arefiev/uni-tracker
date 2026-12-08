import { Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import type { ChecklistItem } from '@/api/types';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';

export type DraftChecklistItem = Omit<ChecklistItem, 'id'> & { id?: string };

export const CHECKLIST_SUGGESTIONS = [
  'CV',
  'Motivation letter',
  'Transcript of records',
  'Diploma',
  'Language certificate',
  'Recommendation letter',
  'Passport copy',
];

export function ChecklistEditor({
  items,
  onChange,
}: {
  items: DraftChecklistItem[];
  onChange: (items: DraftChecklistItem[]) => void;
}) {
  const [draft, setDraft] = useState('');
  const add = (title: string) => {
    const t = title.trim();
    if (!t) return;
    onChange([...items, { title: t, completed: false }]);
    setDraft('');
  };
  const unused = CHECKLIST_SUGGESTIONS.filter(
    (s) => !items.some((i) => i.title.toLowerCase() === s.toLowerCase()),
  );

  return (
    <div className="space-y-2">
      {items.length > 0 && (
        <ul className="divide-y divide-zinc-100 rounded-md border border-zinc-200">
          {items.map((item, i) => (
            <li key={item.id ?? `new-${i}`} className="flex items-center gap-2 px-3 py-1.5">
              <input
                type="checkbox"
                checked={item.completed}
                onChange={(e) =>
                  onChange(
                    items.map((it, j) => (j === i ? { ...it, completed: e.target.checked } : it)),
                  )
                }
                className="h-4 w-4 rounded border-zinc-300 accent-zinc-900"
                aria-label={`Mark ${item.title} complete`}
              />
              <input
                value={item.title}
                onChange={(e) =>
                  onChange(items.map((it, j) => (j === i ? { ...it, title: e.target.value } : it)))
                }
                className={cn(
                  'flex-1 bg-transparent text-sm focus:outline-none',
                  item.completed && 'text-zinc-400 line-through',
                )}
                maxLength={200}
              />
              <button
                type="button"
                onClick={() => onChange(items.filter((_, j) => j !== i))}
                className="rounded p-1 text-zinc-400 hover:bg-zinc-100 hover:text-rose-600"
                aria-label={`Remove ${item.title}`}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex gap-2">
        <Input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              add(draft);
            }
          }}
          placeholder="Add a required document…"
          maxLength={200}
        />
        <Button variant="secondary" onClick={() => add(draft)} disabled={!draft.trim()}>
          <Plus className="h-4 w-4" /> Add
        </Button>
      </div>
      {unused.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {unused.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => add(s)}
              className="rounded-full border border-dashed border-zinc-300 px-2 py-0.5 text-xs text-zinc-600 hover:border-zinc-400 hover:bg-zinc-50"
            >
              + {s}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
