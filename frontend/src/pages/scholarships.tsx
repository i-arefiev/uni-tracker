import { Award, ExternalLink, Pencil, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useDeleteScholarship, useSaveScholarship, useScholarships } from '@/api/hooks';
import type { Scholarship, ScholarshipStatus } from '@/api/types';
import { DeadlineText } from '@/components/badges';
import { PageHeader } from '@/components/layout/app-layout';
import { ScholarshipFormDialog } from '@/components/scholarships';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { useConfirm } from '@/components/ui/confirm';
import { EmptyState, ErrorMessage, PageLoader } from '@/components/ui/misc';
import { useToast } from '@/components/ui/toast';
import { SCHOLARSHIP_STATUS_META, SCHOLARSHIP_STATUSES } from '@/lib/constants';
import { cn } from '@/lib/utils';

export default function ScholarshipsPage() {
  const [params, setParams] = useSearchParams();
  const statusFilter = (params.get('status')?.split(',').filter(Boolean) ??
    []) as ScholarshipStatus[];
  const scholarships = useScholarships({ status: statusFilter });
  const [dialog, setDialog] = useState<{ open: boolean; scholarship?: Scholarship }>({
    open: false,
  });

  const toggleStatus = (s: ScholarshipStatus) => {
    const next = statusFilter.includes(s)
      ? statusFilter.filter((x) => x !== s)
      : [...statusFilter, s];
    const p = new URLSearchParams(params);
    if (next.length) p.set('status', next.join(','));
    else p.delete('status');
    setParams(p, { replace: true });
  };

  const list = scholarships.data ?? [];

  return (
    <div>
      <PageHeader
        title="Scholarships"
        description="Funding you're applying for. Deadlines are included in your Telegram reminders."
        actions={
          <Button onClick={() => setDialog({ open: true })}>
            <Plus className="h-4 w-4" /> Add scholarship
          </Button>
        }
      />

      <div className="mb-4 flex flex-wrap gap-1.5">
        {SCHOLARSHIP_STATUSES.map((s) => {
          const active = statusFilter.includes(s);
          return (
            <button
              key={s}
              type="button"
              onClick={() => toggleStatus(s)}
              aria-pressed={active}
              className={cn(
                'rounded-full px-2.5 py-1 text-xs font-medium ring-1 ring-inset transition-colors',
                active
                  ? SCHOLARSHIP_STATUS_META[s].className
                  : 'bg-white text-zinc-600 ring-zinc-200 hover:bg-zinc-50',
              )}
            >
              {SCHOLARSHIP_STATUS_META[s].label}
            </button>
          );
        })}
      </div>

      <ErrorMessage error={scholarships.error} />
      {scholarships.isLoading ? (
        <PageLoader />
      ) : list.length === 0 ? (
        <EmptyState
          icon={<Award className="h-8 w-8" />}
          title={statusFilter.length ? 'No scholarships match' : 'No scholarships yet'}
          description={
            statusFilter.length
              ? 'Try another status filter.'
              : 'Track grants and stipends with their deadlines, amounts and links.'
          }
          action={
            !statusFilter.length && (
              <Button onClick={() => setDialog({ open: true })}>
                <Plus className="h-4 w-4" /> Add scholarship
              </Button>
            )
          }
        />
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b border-zinc-200 bg-zinc-50 text-left text-xs text-zinc-500">
              <tr>
                <th className="px-4 py-2.5 font-medium">Scholarship</th>
                <th className="px-4 py-2.5 font-medium">Amount</th>
                <th className="px-4 py-2.5 font-medium">Deadline</th>
                <th className="px-4 py-2.5 font-medium">Status</th>
                <th className="px-4 py-2.5 font-medium">For</th>
                <th className="px-4 py-2.5" />
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {list.map((s) => (
                <ScholarshipRow
                  key={s.id}
                  scholarship={s}
                  onEdit={() => setDialog({ open: true, scholarship: s })}
                />
              ))}
            </tbody>
          </table>
        </Card>
      )}

      <ScholarshipFormDialog
        open={dialog.open}
        onClose={() => setDialog({ open: false })}
        scholarship={dialog.scholarship}
      />
    </div>
  );
}

function ScholarshipRow({
  scholarship: s,
  onEdit,
}: {
  scholarship: Scholarship;
  onEdit: () => void;
}) {
  const confirm = useConfirm();
  const toast = useToast();
  const save = useSaveScholarship();
  const remove = useDeleteScholarship();

  const changeStatus = (status: ScholarshipStatus) =>
    save.mutate({ id: s.id, status }, { onError: (err) => toast(err.message, 'error') });

  const onDelete = async () => {
    const ok = await confirm({
      title: `Delete ${s.name}?`,
      confirmLabel: 'Delete',
      destructive: true,
    });
    if (!ok) return;
    await remove.mutateAsync(s.id);
    toast('Scholarship deleted');
  };

  return (
    <tr className="align-top hover:bg-zinc-50/60">
      <td className="px-4 py-3">
        <button type="button" onClick={onEdit} className="text-left font-medium hover:underline">
          {s.name}
        </button>
        {s.provider && <div className="text-xs text-zinc-500">{s.provider}</div>}
        {s.notes && <div className="mt-0.5 line-clamp-1 text-xs text-zinc-400">{s.notes}</div>}
      </td>
      <td className="px-4 py-3 whitespace-nowrap">{s.amount ?? '—'}</td>
      <td className="px-4 py-3">
        <DeadlineText deadline={s.deadline} />
      </td>
      <td className="px-4 py-3">
        <select
          value={s.status}
          onChange={(e) => changeStatus(e.target.value as ScholarshipStatus)}
          aria-label={`Status of ${s.name}`}
          className={cn(
            'cursor-pointer rounded-full border-0 py-0.5 pr-7 pl-2 text-xs font-medium ring-1 ring-inset',
            SCHOLARSHIP_STATUS_META[s.status].className,
          )}
        >
          {SCHOLARSHIP_STATUSES.map((st) => (
            <option key={st} value={st}>
              {SCHOLARSHIP_STATUS_META[st].label}
            </option>
          ))}
        </select>
      </td>
      <td className="px-4 py-3">
        {s.application ? (
          <Link to={`/applications/${s.application.id}`} className="hover:underline">
            <div className="text-sm">{s.application.program.university.name}</div>
            <div className="text-xs text-zinc-500">{s.application.program.name}</div>
          </Link>
        ) : (
          <span className="text-zinc-400">—</span>
        )}
      </td>
      <td className="px-4 py-3">
        <div className="flex justify-end">
          {s.url && (
            <a
              href={s.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-8 w-8 items-center justify-center rounded-md text-zinc-600 hover:bg-zinc-100"
              aria-label="Open website"
              title="Open website"
            >
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          )}
          <Button size="icon" variant="ghost" onClick={onEdit} aria-label="Edit" title="Edit">
            <Pencil className="h-3.5 w-3.5" />
          </Button>
          <Button
            size="icon"
            variant="ghost"
            onClick={() => void onDelete().catch((err: Error) => toast(err.message, 'error'))}
            aria-label="Delete"
            title="Delete"
          >
            <Trash2 className="h-3.5 w-3.5 text-rose-600" />
          </Button>
        </div>
      </td>
    </tr>
  );
}
