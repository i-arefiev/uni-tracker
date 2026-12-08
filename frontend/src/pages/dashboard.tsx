import { Columns3, FileText, MessageSquare, Plus, Rows3, Search, X } from 'lucide-react';
import { useMemo, useState, type DragEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useApplications, useTags, useUniversities, useUpdateApplication } from '@/api/hooks';
import type { ApplicationFilters, ApplicationListItem, ApplicationStatus } from '@/api/types';
import { DeadlineText, StatusBadge } from '@/components/badges';
import { PageHeader } from '@/components/layout/app-layout';
import { NewApplicationDialog } from '@/components/new-application';
import { TAG_STYLE, TagList } from '@/components/tags';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input, Select } from '@/components/ui/input';
import { EmptyState, ErrorMessage, PageLoader } from '@/components/ui/misc';
import { Tabs } from '@/components/ui/tabs';
import { useToast } from '@/components/ui/toast';
import { DEGREE_LABEL, STATUS_META, STATUSES } from '@/lib/constants';
import { cn, daysUntil } from '@/lib/utils';

type View = 'table' | 'board';
type Sort = NonNullable<ApplicationFilters['sort']>;

const SORT_LABEL: Record<Sort, string> = {
  deadline: 'Nearest deadline',
  updated: 'Recently updated',
  created: 'Recently added',
  university: 'University (A–Z)',
  status: 'Status',
};

export default function DashboardPage() {
  const [params, setParams] = useSearchParams();
  const [newOpen, setNewOpen] = useState(false);
  const [searchDraft, setSearchDraft] = useState(params.get('q') ?? '');

  const view = (params.get('view') as View) || 'table';
  const statusFilter = (params.get('status')?.split(',').filter(Boolean) ??
    []) as ApplicationStatus[];
  const tagFilter = params.get('tags')?.split(',').filter(Boolean) ?? [];
  const filters: ApplicationFilters = {
    status: statusFilter.length ? statusFilter : undefined,
    country: params.get('country') ?? undefined,
    q: params.get('q') ?? undefined,
    includeArchived: params.get('archived') === '1',
    tags: tagFilter.length ? tagFilter : undefined,
    sort: (params.get('sort') as Sort) || 'deadline',
  };

  const update = (key: string, value: string | null) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: true });
  };

  const applications = useApplications(filters);
  const tags = useTags();
  const universities = useUniversities('all');
  const countries = useMemo(
    () =>
      Array.from(
        new Set((universities.data ?? []).map((u) => u.country).filter((c): c is string => !!c)),
      ).sort(),
    [universities.data],
  );

  const toggleStatus = (s: ApplicationStatus) => {
    const next = statusFilter.includes(s)
      ? statusFilter.filter((x) => x !== s)
      : [...statusFilter, s];
    update('status', next.join(',') || null);
  };

  const toggleTag = (id: string) => {
    const next = tagFilter.includes(id) ? tagFilter.filter((x) => x !== id) : [...tagFilter, id];
    update('tags', next.join(',') || null);
  };

  const hasFilters = !!(
    filters.status ||
    filters.country ||
    filters.q ||
    filters.includeArchived ||
    filters.tags
  );
  const list = applications.data ?? [];

  return (
    <div>
      <PageHeader
        title="Applications"
        description="Everything you're applying to, sorted by what's due next."
        actions={
          <Button onClick={() => setNewOpen(true)}>
            <Plus className="h-4 w-4" /> New application
          </Button>
        }
      />

      <Stats applications={list} />

      <Card className="mb-4 p-3">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
          <form
            className="relative flex-1"
            onSubmit={(e) => {
              e.preventDefault();
              update('q', searchDraft.trim() || null);
            }}
          >
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
            <Input
              value={searchDraft}
              onChange={(e) => setSearchDraft(e.target.value)}
              onBlur={() => update('q', searchDraft.trim() || null)}
              placeholder="Search university, program, city…"
              className="pl-9"
              aria-label="Search applications"
            />
          </form>
          <div className="flex flex-wrap items-center gap-2">
            <Select
              value={filters.country ?? ''}
              onChange={(e) => update('country', e.target.value || null)}
              className="w-auto"
              aria-label="Filter by country"
            >
              <option value="">All countries</option>
              {countries.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </Select>
            <Select
              value={filters.sort}
              onChange={(e) =>
                update('sort', e.target.value === 'deadline' ? null : e.target.value)
              }
              className="w-auto"
              aria-label="Sort by"
            >
              {Object.entries(SORT_LABEL).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
            <label className="flex items-center gap-2 px-1 text-sm text-zinc-600">
              <input
                type="checkbox"
                checked={!!filters.includeArchived}
                onChange={(e) => update('archived', e.target.checked ? '1' : null)}
                className="h-4 w-4 accent-zinc-900"
              />
              Archived
            </label>
            <Tabs
              value={view}
              onChange={(v) => update('view', v === 'table' ? null : v)}
              items={[
                {
                  value: 'table',
                  label: (
                    <>
                      <Rows3 className="h-4 w-4" /> Table
                    </>
                  ),
                },
                {
                  value: 'board',
                  label: (
                    <>
                      <Columns3 className="h-4 w-4" /> Board
                    </>
                  ),
                },
              ]}
            />
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          {STATUSES.map((s) => {
            const active = statusFilter.includes(s);
            return (
              <button
                key={s}
                type="button"
                onClick={() => toggleStatus(s)}
                aria-pressed={active}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ring-1 ring-inset transition-colors',
                  active
                    ? STATUS_META[s].className
                    : 'bg-white text-zinc-600 ring-zinc-200 hover:bg-zinc-50',
                )}
              >
                <span className={cn('h-1.5 w-1.5 rounded-full', STATUS_META[s].dot)} />
                {STATUS_META[s].label}
              </button>
            );
          })}
          {(tags.data?.length ?? 0) > 0 && (
            <span className="mx-1 h-4 w-px bg-zinc-200" aria-hidden />
          )}
          {tags.data?.map((t) => {
            const active = tagFilter.includes(t.id);
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => toggleTag(t.id)}
                aria-pressed={active}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ring-1 ring-inset transition-colors',
                  active
                    ? TAG_STYLE[t.color].chip
                    : 'bg-white text-zinc-600 ring-zinc-200 hover:bg-zinc-50',
                )}
              >
                <span className={cn('h-1.5 w-1.5 rounded-full', TAG_STYLE[t.color].dot)} />
                {t.name}
              </button>
            );
          })}
          {hasFilters && (
            <button
              type="button"
              onClick={() => {
                setSearchDraft('');
                setParams(view === 'board' ? { view } : {}, { replace: true });
              }}
              className="ml-1 inline-flex items-center gap-1 text-xs text-zinc-500 hover:text-zinc-900"
            >
              <X className="h-3 w-3" /> Clear filters
            </button>
          )}
        </div>
      </Card>

      <ErrorMessage error={applications.error} />
      {applications.isLoading ? (
        <PageLoader />
      ) : list.length === 0 ? (
        <EmptyState
          title={hasFilters ? 'No applications match your filters' : 'No applications yet'}
          description={
            hasFilters
              ? 'Try removing some filters.'
              : 'Add a university and its programs, then start tracking your applications.'
          }
          action={
            !hasFilters && (
              <div className="flex gap-2">
                <Link
                  to="/universities"
                  className="text-sm font-medium text-zinc-900 underline-offset-4 hover:underline"
                >
                  Go to universities
                </Link>
              </div>
            )
          }
        />
      ) : view === 'table' ? (
        <ApplicationsTable applications={list} />
      ) : (
        <ApplicationsBoard
          applications={list}
          visibleStatuses={statusFilter.length ? statusFilter : STATUSES}
        />
      )}

      <NewApplicationDialog open={newOpen} onClose={() => setNewOpen(false)} />
    </div>
  );
}

function Stats({ applications }: { applications: ApplicationListItem[] }) {
  const dueSoon = applications.filter((a) => {
    const d = daysUntil(a.program.deadline);
    return d !== null && d >= 0 && d <= 30 && ['INTERESTED', 'PREPARING'].includes(a.status);
  }).length;
  const submitted = applications.filter(
    (a) => !['INTERESTED', 'PREPARING'].includes(a.status),
  ).length;
  const offers = applications.filter((a) => a.status === 'OFFER').length;
  const items = [
    { label: 'Tracked', value: applications.length },
    { label: 'Due in 30 days', value: dueSoon, tone: dueSoon > 0 ? 'text-rose-600' : undefined },
    { label: 'Submitted', value: submitted },
    { label: 'Offers', value: offers, tone: offers > 0 ? 'text-emerald-600' : undefined },
  ];
  return (
    <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
      {items.map((i) => (
        <Card key={i.label} className="px-4 py-3">
          <div className="text-xs font-medium text-zinc-500">{i.label}</div>
          <div className={cn('mt-1 text-2xl font-semibold tabular-nums', i.tone)}>{i.value}</div>
        </Card>
      ))}
    </div>
  );
}

function ChecklistMeter({ total, completed }: { total: number; completed: number }) {
  if (total === 0) return <span className="text-xs text-zinc-400">—</span>;
  const pct = Math.round((completed / total) * 100);
  return (
    <div className="flex items-center gap-2" title={`${completed} of ${total} documents ready`}>
      <div className="h-1.5 w-16 overflow-hidden rounded-full bg-zinc-100">
        <div
          className={cn('h-full rounded-full', pct === 100 ? 'bg-emerald-500' : 'bg-zinc-900')}
          style={{ width: `${pct}%` }}
        />
      </div>
      <span className="text-xs tabular-nums text-zinc-500">
        {completed}/{total}
      </span>
    </div>
  );
}

function ApplicationsTable({ applications }: { applications: ApplicationListItem[] }) {
  const navigate = useNavigate();
  return (
    <Card className="overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="border-b border-zinc-200 bg-zinc-50/80 text-left text-xs font-medium uppercase tracking-wide text-zinc-500">
            <tr>
              <th className="px-4 py-2.5">University / Program</th>
              <th className="px-4 py-2.5">Status</th>
              <th className="px-4 py-2.5">Deadline</th>
              <th className="hidden px-4 py-2.5 md:table-cell">Documents</th>
              <th className="hidden px-4 py-2.5 lg:table-cell">Activity</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100">
            {applications.map((a) => (
              <tr
                key={a.id}
                onClick={() => navigate(`/applications/${a.id}`)}
                className="cursor-pointer transition-colors hover:bg-zinc-50"
              >
                <td className="px-4 py-3">
                  <Link
                    to={`/applications/${a.id}`}
                    className="font-medium text-zinc-900 hover:underline"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {a.program.university.name}
                  </Link>
                  <div className="text-xs text-zinc-500">
                    {a.program.name} · {DEGREE_LABEL[a.program.degree]}
                    {a.program.university.country && ` · ${a.program.university.country}`}
                    {a.program.university.isArchived && ' · archived'}
                  </div>
                  <TagList tags={a.tags} className="mt-1" />
                </td>
                <td className="px-4 py-3">
                  <StatusBadge status={a.status} />
                </td>
                <td className="px-4 py-3">
                  <DeadlineText deadline={a.program.deadline} />
                </td>
                <td className="hidden px-4 py-3 md:table-cell">
                  <ChecklistMeter {...a.checklist} />
                </td>
                <td className="hidden px-4 py-3 text-xs text-zinc-500 lg:table-cell">
                  <span className="inline-flex items-center gap-3">
                    <span className="inline-flex items-center gap-1">
                      <MessageSquare className="h-3.5 w-3.5" /> {a._count.comments}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <FileText className="h-3.5 w-3.5" /> {a._count.documents}
                    </span>
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

function ApplicationsBoard({
  applications,
  visibleStatuses,
}: {
  applications: ApplicationListItem[];
  visibleStatuses: ApplicationStatus[];
}) {
  const update = useUpdateApplication();
  const toast = useToast();
  const [dragOver, setDragOver] = useState<ApplicationStatus | null>(null);
  const columns = STATUSES.filter((s) => visibleStatuses.includes(s));

  const onDrop = (status: ApplicationStatus) => (e: DragEvent) => {
    e.preventDefault();
    setDragOver(null);
    const id = e.dataTransfer.getData('text/application-id');
    const app = applications.find((a) => a.id === id);
    if (!app || app.status === status) return;
    update.mutate(
      { id, status },
      {
        onSuccess: () => toast(`Moved to ${STATUS_META[status].label}`),
        onError: (err) => toast(err.message, 'error'),
      },
    );
  };

  return (
    <div className="-mx-4 overflow-x-auto px-4 pb-2 sm:-mx-6 sm:px-6">
      <div className="flex min-w-max gap-3">
        {columns.map((status) => {
          const items = applications.filter((a) => a.status === status);
          return (
            <div
              key={status}
              onDragOver={(e) => {
                e.preventDefault();
                setDragOver(status);
              }}
              onDragLeave={() => setDragOver((s) => (s === status ? null : s))}
              onDrop={onDrop(status)}
              className={cn(
                'flex w-64 shrink-0 flex-col rounded-lg border bg-zinc-100/60 p-2 transition-colors',
                dragOver === status ? 'border-zinc-400 bg-zinc-100' : 'border-transparent',
              )}
            >
              <div className="mb-2 flex items-center justify-between px-1">
                <StatusBadge status={status} />
                <span className="text-xs tabular-nums text-zinc-500">{items.length}</span>
              </div>
              <div className="flex min-h-24 flex-col gap-2">
                {items.map((a) => (
                  <Link
                    key={a.id}
                    to={`/applications/${a.id}`}
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.setData('text/application-id', a.id);
                      e.dataTransfer.effectAllowed = 'move';
                    }}
                    className="block rounded-md border border-zinc-200 bg-white p-3 shadow-sm transition-shadow hover:shadow"
                  >
                    <div className="text-sm font-medium text-zinc-900">
                      {a.program.university.name}
                    </div>
                    <div className="mt-0.5 text-xs text-zinc-500">{a.program.name}</div>
                    <TagList tags={a.tags} className="mt-1.5" />
                    <div className="mt-2 flex items-center justify-between text-xs">
                      <DeadlineText deadline={a.program.deadline} className="text-xs" />
                    </div>
                    {a.checklist.total > 0 && (
                      <div className="mt-2">
                        <ChecklistMeter {...a.checklist} />
                      </div>
                    )}
                  </Link>
                ))}
              </div>
            </div>
          );
        })}
      </div>
      <p className="mt-2 text-xs text-zinc-400">
        Tip: drag cards between columns to change their status.
      </p>
    </div>
  );
}
