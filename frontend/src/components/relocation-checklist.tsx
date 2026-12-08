import { Plane, Plus, X } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useUpdateApplication } from '@/api/hooks';
import type { ChecklistItem } from '@/api/types';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { useToast } from '@/components/ui/toast';
import { cn } from '@/lib/utils';

/** Relocation & visa to-dos, shown on an application while its status is OFFER. */
export function RelocationChecklistCard({
  applicationId,
  items,
}: {
  applicationId: string;
  items: ChecklistItem[];
}) {
  const update = useUpdateApplication();
  const toast = useToast();
  const [draft, setDraft] = useState('');
  const done = items.filter((i) => i.completed).length;

  const save = (next: Array<Partial<ChecklistItem> & { title: string }>, onSuccess?: () => void) =>
    update.mutate(
      { id: applicationId, relocationChecklist: next },
      { onSuccess, onError: (err) => toast(err.message, 'error') },
    );

  const add = (e: FormEvent) => {
    e.preventDefault();
    const title = draft.trim();
    if (!title) return;
    save([...items, { title, completed: false }], () => setDraft(''));
  };

  return (
    <Card className="border-emerald-200">
      <CardHeader>
        <div className="flex items-center gap-2">
          <Plane className="h-4 w-4 text-emerald-600" />
          <CardTitle>Relocation & visa</CardTitle>
        </div>
        <span className="text-xs text-zinc-500 tabular-nums">
          {done}/{items.length} done
        </span>
      </CardHeader>
      <CardContent className="space-y-3">
        {items.length > 0 && (
          <div className="h-1.5 overflow-hidden rounded-full bg-zinc-100">
            <div
              className="h-full rounded-full bg-emerald-500 transition-all"
              style={{ width: `${(done / items.length) * 100}%` }}
            />
          </div>
        )}
        <ul className="space-y-1">
          {items.map((item) => (
            <li key={item.id} className="group flex items-start gap-2">
              <label className="flex flex-1 cursor-pointer items-start gap-2 py-0.5 text-sm">
                <input
                  type="checkbox"
                  checked={item.completed}
                  disabled={update.isPending}
                  onChange={(e) =>
                    save(
                      items.map((i) =>
                        i.id === item.id ? { ...i, completed: e.target.checked } : i,
                      ),
                    )
                  }
                  className="mt-0.5 h-4 w-4 shrink-0 accent-emerald-600"
                />
                <span className={cn(item.completed && 'text-zinc-400 line-through')}>
                  {item.title}
                </span>
              </label>
              <button
                type="button"
                onClick={() => save(items.filter((i) => i.id !== item.id))}
                disabled={update.isPending}
                className="rounded p-0.5 text-zinc-400 opacity-0 group-hover:opacity-100 hover:text-rose-600 focus:opacity-100"
                aria-label={`Remove ${item.title}`}
                title="Remove"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </li>
          ))}
        </ul>
        <form onSubmit={add} className="flex gap-2">
          <Input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="Add a step…"
            maxLength={200}
            aria-label="New checklist item"
            className="h-8 text-sm"
          />
          <Button
            type="submit"
            size="icon"
            variant="secondary"
            disabled={!draft.trim() || update.isPending}
            aria-label="Add item"
          >
            <Plus className="h-4 w-4" />
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
