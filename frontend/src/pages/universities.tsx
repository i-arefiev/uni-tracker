import { Archive, ArchiveRestore, BookOpen, MapPin, Plus, Search } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useArchiveUniversity, useUniversities } from '@/api/hooks';
import type { UniversityListItem } from '@/api/types';
import { DeadlineText, PriorityBadge } from '@/components/badges';
import { PageHeader } from '@/components/layout/app-layout';
import { UniversityFormDialog } from '@/components/university-form';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { EmptyState, ErrorMessage, PageLoader } from '@/components/ui/misc';
import { Tabs } from '@/components/ui/tabs';
import { useToast } from '@/components/ui/toast';

type Scope = 'false' | 'true' | 'all';

export default function UniversitiesPage() {
  const [scope, setScope] = useState<Scope>('false');
  const [search, setSearch] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const navigate = useNavigate();
  const universities = useUniversities(scope);

  const q = search.trim().toLowerCase();
  const list = (universities.data ?? []).filter(
    (u) => !q || [u.name, u.city, u.country].some((v) => v?.toLowerCase().includes(q)),
  );

  return (
    <div>
      <PageHeader
        title="Universities"
        description="Your shortlist — notes, programs, and deadlines in one place."
        actions={
          <Button onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" /> Add university
          </Button>
        }
      />
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center">
        <Tabs
          value={scope}
          onChange={setScope}
          items={[
            { value: 'false', label: 'Active' },
            { value: 'true', label: 'Archived' },
            { value: 'all', label: 'All' },
          ]}
        />
        <div className="relative sm:ml-auto sm:w-72">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by name or location"
            className="pl-9"
            aria-label="Filter universities"
          />
        </div>
      </div>

      <ErrorMessage error={universities.error} />
      {universities.isLoading ? (
        <PageLoader />
      ) : list.length === 0 ? (
        <EmptyState
          icon={<BookOpen className="h-8 w-8" />}
          title={scope === 'true' ? 'No archived universities' : 'No universities yet'}
          description={
            scope === 'true'
              ? 'Universities you archive will show up here.'
              : 'Add the universities you are considering to start tracking programs and applications.'
          }
          action={
            scope !== 'true' && (
              <Button onClick={() => setCreateOpen(true)}>
                <Plus className="h-4 w-4" /> Add university
              </Button>
            )
          }
        />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {list.map((u) => (
            <UniversityCard key={u.id} university={u} />
          ))}
        </div>
      )}

      <UniversityFormDialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreated={(u) => navigate(`/universities/${u.id}`)}
      />
    </div>
  );
}

function UniversityCard({ university: u }: { university: UniversityListItem }) {
  const archive = useArchiveUniversity();
  const toast = useToast();
  return (
    <Card className="group flex flex-col p-4 transition-shadow hover:shadow-md">
      <div className="flex items-start justify-between gap-2">
        <Link to={`/universities/${u.id}`} className="min-w-0 flex-1">
          <h3 className="truncate font-semibold text-zinc-900 group-hover:underline">{u.name}</h3>
          {(u.city || u.country) && (
            <p className="mt-0.5 flex items-center gap-1 text-xs text-zinc-500">
              <MapPin className="h-3 w-3" />
              {[u.city, u.country].filter(Boolean).join(', ')}
            </p>
          )}
        </Link>
        <button
          type="button"
          onClick={() =>
            archive.mutate(
              { id: u.id, archived: !u.isArchived },
              {
                onSuccess: () =>
                  toast(u.isArchived ? 'University restored' : 'University archived'),
              },
            )
          }
          className="rounded-md p-1.5 text-zinc-400 opacity-0 transition-opacity hover:bg-zinc-100 hover:text-zinc-700 focus:opacity-100 group-hover:opacity-100"
          title={u.isArchived ? 'Restore' : 'Archive'}
          aria-label={u.isArchived ? 'Restore university' : 'Archive university'}
        >
          {u.isArchived ? <ArchiveRestore className="h-4 w-4" /> : <Archive className="h-4 w-4" />}
        </button>
      </div>
      <div className="mb-3 mt-3 flex flex-wrap gap-1.5">
        <PriorityBadge priority={u.priority} />
        {u.isArchived && <Badge>Archived</Badge>}
      </div>
      <div className="mt-auto grid grid-cols-3 gap-2 border-t border-zinc-100 pt-3 text-xs">
        <div>
          <div className="text-zinc-500">Programs</div>
          <div className="font-medium tabular-nums">{u.programCount}</div>
        </div>
        <div>
          <div className="text-zinc-500">Applications</div>
          <div className="font-medium tabular-nums">{u.applicationCount}</div>
        </div>
        <div>
          <div className="text-zinc-500">Next deadline</div>
          <DeadlineText
            deadline={u.nextDeadline}
            className="block truncate [&>span:last-child]:hidden"
          />
        </div>
      </div>
    </Card>
  );
}
