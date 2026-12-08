import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  CalendarClock,
  ExternalLink,
  GraduationCap,
  Languages,
  MapPin,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  useArchiveUniversity,
  useDeleteProgram,
  useDeleteUniversity,
  useUniversity,
  useUpdateProgram,
  useUpdateUniversity,
} from '@/api/hooks';
import type { Program, UniversityDetail } from '@/api/types';
import { DeadlineText, PriorityBadge, StatusBadge } from '@/components/badges';
import { PageHeader } from '@/components/layout/app-layout';
import { MarkdownEditor, MarkdownView } from '@/components/markdown';
import { NewApplicationDialog } from '@/components/new-application';
import { EligibilityBadge } from '@/components/eligibility';
import { ProgramFormDialog } from '@/components/program-form';
import { UniversityFormDialog } from '@/components/university-form';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { useConfirm } from '@/components/ui/confirm';
import { EmptyState, ErrorMessage, PageLoader } from '@/components/ui/misc';
import { useToast } from '@/components/ui/toast';
import { DEGREE_LABEL } from '@/lib/constants';
import { cn, formatDate } from '@/lib/utils';

export default function UniversityDetailPage() {
  const { id = '' } = useParams();
  const university = useUniversity(id);

  if (university.isLoading) return <PageLoader />;
  if (university.error || !university.data) {
    return (
      <div className="space-y-4">
        <ErrorMessage error={university.error ?? new Error('University not found')} />
        <Link to="/universities" className="text-sm text-zinc-600 hover:underline">
          ← Back to universities
        </Link>
      </div>
    );
  }
  return <UniversityView university={university.data} />;
}

function UniversityView({ university: u }: { university: UniversityDetail }) {
  const navigate = useNavigate();
  const confirm = useConfirm();
  const toast = useToast();
  const archive = useArchiveUniversity();
  const remove = useDeleteUniversity();
  const [editOpen, setEditOpen] = useState(false);
  const [programDialog, setProgramDialog] = useState<{ open: boolean; program?: Program }>({
    open: false,
  });
  const [applyFor, setApplyFor] = useState<string | null>(null);

  const applications = u.programs.flatMap((p) => p.applications.map((a) => ({ ...a, program: p })));

  const onDelete = async () => {
    const ok = await confirm({
      title: `Delete ${u.name}?`,
      description:
        'This permanently deletes the university, all its programs and applications, every comment, and all uploaded files. Consider archiving instead.',
      confirmLabel: 'Delete permanently',
      destructive: true,
    });
    if (!ok) return;
    await remove.mutateAsync(u.id);
    toast('University deleted');
    navigate('/universities');
  };

  return (
    <div>
      <Link
        to="/universities"
        className="mb-4 inline-flex items-center gap-1 text-sm text-zinc-500 hover:text-zinc-900"
      >
        <ArrowLeft className="h-4 w-4" /> Universities
      </Link>
      <PageHeader
        title={u.name}
        description={
          <span className="flex flex-wrap items-center gap-x-4 gap-y-1">
            {(u.city || u.country) && (
              <span className="inline-flex items-center gap-1">
                <MapPin className="h-3.5 w-3.5" />
                {[u.city, u.country].filter(Boolean).join(', ')}
              </span>
            )}
            {u.websiteUrl && (
              <a
                href={u.websiteUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 hover:text-zinc-900 hover:underline"
              >
                Website <ExternalLink className="h-3 w-3" />
              </a>
            )}
            {u.portalUrl && (
              <a
                href={u.portalUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 hover:text-zinc-900 hover:underline"
              >
                Application portal <ExternalLink className="h-3 w-3" />
              </a>
            )}
          </span>
        }
        actions={
          <>
            <Button variant="secondary" onClick={() => setEditOpen(true)}>
              <Pencil className="h-4 w-4" /> Edit
            </Button>
            <Button
              variant="secondary"
              loading={archive.isPending}
              onClick={() =>
                archive.mutate(
                  { id: u.id, archived: !u.isArchived },
                  {
                    onSuccess: () =>
                      toast(u.isArchived ? 'University restored' : 'University archived'),
                  },
                )
              }
            >
              {u.isArchived ? (
                <ArchiveRestore className="h-4 w-4" />
              ) : (
                <Archive className="h-4 w-4" />
              )}
              {u.isArchived ? 'Unarchive' : 'Archive'}
            </Button>
            <Button
              variant="ghost"
              onClick={() => void onDelete()}
              aria-label="Delete university"
              title="Delete"
            >
              <Trash2 className="h-4 w-4 text-rose-600" />
            </Button>
          </>
        }
      >
        <div className="mt-3 flex flex-wrap gap-1.5">
          <PriorityBadge priority={u.priority} />
          {u.isArchived && <Badge>Archived</Badge>}
        </div>
      </PageHeader>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card>
            <CardHeader>
              <CardTitle>Programs ({u.programs.length})</CardTitle>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => setProgramDialog({ open: true })}
              >
                <Plus className="h-3.5 w-3.5" /> Add program
              </Button>
            </CardHeader>
            <CardContent className="space-y-3">
              {u.programs.length === 0 ? (
                <EmptyState
                  icon={<GraduationCap className="h-7 w-7" />}
                  title="No programs yet"
                  description="Add the programs you're interested in, with deadlines and required documents."
                />
              ) : (
                u.programs.map((p) => (
                  <ProgramCard
                    key={p.id}
                    program={p}
                    onEdit={() => setProgramDialog({ open: true, program: p })}
                    onApply={() => setApplyFor(p.id)}
                  />
                ))
              )}
            </CardContent>
          </Card>

          <NotesCard university={u} />
        </div>

        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Applications ({applications.length})</CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              {applications.length === 0 ? (
                <p className="px-5 py-4 text-sm text-zinc-500">
                  No applications yet. Start one from a program.
                </p>
              ) : (
                <ul className="divide-y divide-zinc-100">
                  {applications.map((a) => (
                    <li key={a.id}>
                      <Link
                        to={`/applications/${a.id}`}
                        className="flex items-center justify-between gap-3 px-5 py-3 hover:bg-zinc-50"
                      >
                        <div className="min-w-0">
                          <div className="truncate text-sm font-medium">{a.program.name}</div>
                          <div className="text-xs text-zinc-500">
                            Due {formatDate(a.program.deadline)}
                          </div>
                        </div>
                        <StatusBadge status={a.status} />
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      <UniversityFormDialog open={editOpen} onClose={() => setEditOpen(false)} university={u} />
      <ProgramFormDialog
        open={programDialog.open}
        onClose={() => setProgramDialog({ open: false })}
        universityId={u.id}
        program={programDialog.program}
      />
      <NewApplicationDialog
        open={applyFor !== null}
        onClose={() => setApplyFor(null)}
        universityId={u.id}
        programId={applyFor ?? undefined}
      />
    </div>
  );
}

function NotesCard({ university }: { university: UniversityDetail }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(university.notes);
  const update = useUpdateUniversity(university.id);
  const toast = useToast();

  const save = () =>
    update.mutate(
      { notes: draft },
      {
        onSuccess: () => {
          setEditing(false);
          toast('Notes saved');
        },
      },
    );

  return (
    <Card>
      <CardHeader>
        <CardTitle>Notes</CardTitle>
        {!editing && (
          <Button
            size="sm"
            variant="secondary"
            onClick={() => {
              setDraft(university.notes);
              setEditing(true);
            }}
          >
            <Pencil className="h-3.5 w-3.5" /> Edit
          </Button>
        )}
      </CardHeader>
      <CardContent>
        {editing ? (
          <div className="space-y-3">
            <MarkdownEditor
              value={draft}
              onChange={setDraft}
              placeholder="Why this university? Pros and cons, contacts, research groups, accommodation…"
              minRows={14}
            />
            <ErrorMessage error={update.error} />
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setEditing(false)}>
                Cancel
              </Button>
              <Button onClick={save} loading={update.isPending}>
                Save notes
              </Button>
            </div>
          </div>
        ) : university.notes.trim() ? (
          <MarkdownView source={university.notes} />
        ) : (
          <p className="text-sm text-zinc-500">
            No notes yet.{' '}
            <button
              type="button"
              onClick={() => setEditing(true)}
              className="font-medium text-zinc-900 hover:underline"
            >
              Write some
            </button>{' '}
            — Markdown is supported.
          </p>
        )}
      </CardContent>
    </Card>
  );
}

function ProgramCard({
  program: p,
  onEdit,
  onApply,
}: {
  program: UniversityDetail['programs'][number];
  onEdit: () => void;
  onApply: () => void;
}) {
  const update = useUpdateProgram();
  const remove = useDeleteProgram();
  const confirm = useConfirm();
  const toast = useToast();
  const done = p.requiredDocs.filter((d) => d.completed).length;

  const toggle = (itemId: string, completed: boolean) =>
    update.mutate(
      {
        id: p.id,
        requiredDocs: p.requiredDocs.map((d) => (d.id === itemId ? { ...d, completed } : d)),
      },
      { onError: (err) => toast(err.message, 'error') },
    );

  const onDelete = async () => {
    const ok = await confirm({
      title: `Delete ${p.name}?`,
      description:
        p.applications.length > 0
          ? `This also deletes ${p.applications.length} application(s) with their comments and files.`
          : 'This program will be removed.',
      confirmLabel: 'Delete',
      destructive: true,
    });
    if (!ok) return;
    await remove.mutateAsync(p.id);
    toast('Program deleted');
  };

  return (
    <div className="rounded-lg border border-zinc-200 p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="font-medium text-zinc-900">{p.name}</h3>
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-500">
            <Badge>{DEGREE_LABEL[p.degree]}</Badge>
            <EligibilityBadge eligibility={p.eligibility} />
            {p.language && (
              <span className="inline-flex items-center gap-1">
                <Languages className="h-3.5 w-3.5" /> {p.language}
              </span>
            )}
            {p.openDate && (
              <span className="inline-flex items-center gap-1">
                <CalendarClock className="h-3.5 w-3.5" /> Opens {formatDate(p.openDate)}
              </span>
            )}
          </div>
        </div>
        <div className="flex items-center gap-1">
          {p.applications.length === 0 ? (
            <Button size="sm" onClick={onApply}>
              <Plus className="h-3.5 w-3.5" /> Track application
            </Button>
          ) : (
            p.applications.map((a) => (
              <Link key={a.id} to={`/applications/${a.id}`} title="Open application">
                <StatusBadge status={a.status} className="hover:opacity-80" />
              </Link>
            ))
          )}
          <Button
            size="icon"
            variant="ghost"
            onClick={onEdit}
            aria-label="Edit program"
            title="Edit"
          >
            <Pencil className="h-3.5 w-3.5" />
          </Button>
          <Button
            size="icon"
            variant="ghost"
            onClick={() => void onDelete()}
            aria-label="Delete program"
            title="Delete"
          >
            <Trash2 className="h-3.5 w-3.5 text-rose-600" />
          </Button>
        </div>
      </div>

      <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-3">
        <div>
          <dt className="text-xs text-zinc-500">Deadline</dt>
          <dd>
            <DeadlineText deadline={p.deadline} />
          </dd>
        </div>
        {p.eligibility && p.eligibility.checks.length > 0 && (
          <div>
            <dt className="text-xs text-zinc-500">Minimum</dt>
            <dd>{p.eligibility.checks.map((c) => c.requirement).join(' · ')}</dd>
          </div>
        )}
        {p.tuitionInfo && (
          <div>
            <dt className="text-xs text-zinc-500">Tuition</dt>
            <dd className="whitespace-pre-line">{p.tuitionInfo}</dd>
          </div>
        )}
        {p.scholarshipInfo && (
          <div>
            <dt className="text-xs text-zinc-500">Scholarships</dt>
            <dd className="whitespace-pre-line">{p.scholarshipInfo}</dd>
          </div>
        )}
      </dl>
      {p.requirementsNotes && (
        <div className="mt-3">
          <div className="text-xs text-zinc-500">Requirements</div>
          <p className="whitespace-pre-line text-sm">{p.requirementsNotes}</p>
        </div>
      )}

      {p.requiredDocs.length > 0 && (
        <div className="mt-3">
          <div className="mb-1.5 text-xs text-zinc-500">
            Required documents · {done}/{p.requiredDocs.length} ready
          </div>
          <ul className="grid gap-1 sm:grid-cols-2">
            {p.requiredDocs.map((d) => (
              <li key={d.id}>
                <label className="flex cursor-pointer items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={d.completed}
                    onChange={(e) => toggle(d.id, e.target.checked)}
                    disabled={update.isPending}
                    className="h-4 w-4 accent-zinc-900"
                  />
                  <span className={cn(d.completed && 'text-zinc-400 line-through')}>{d.title}</span>
                </label>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
