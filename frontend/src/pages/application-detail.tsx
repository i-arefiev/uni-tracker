import {
  ArrowLeft,
  ExternalLink,
  FileText,
  Mail,
  MessageSquare,
  Pencil,
  Trash2,
} from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  useApplication,
  useDeleteApplication,
  useUpdateApplication,
  useUpdateProgram,
} from '@/api/hooks';
import type { ApplicationDetail, ApplicationStatus, DocumentFile } from '@/api/types';
import { ActivityFeed } from '@/components/activity-feed';
import { DeadlineText, StatusBadge } from '@/components/badges';
import { DocumentPreviewDialog } from '@/components/document-preview';
import { DocumentsTab } from '@/components/documents-tab';
import { EligibilityBadge } from '@/components/eligibility';
import { RelocationChecklistCard } from '@/components/relocation-checklist';
import { ApplicationScholarshipsCard } from '@/components/scholarships';
import { EmailTemplatesDialog } from '@/components/snippets';
import { TagPicker } from '@/components/tags';
import { PageHeader } from '@/components/layout/app-layout';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { useConfirm } from '@/components/ui/confirm';
import { Field, Input, Select, Textarea } from '@/components/ui/input';
import { ErrorMessage, PageLoader } from '@/components/ui/misc';
import { Tabs } from '@/components/ui/tabs';
import { useToast } from '@/components/ui/toast';
import { DEGREE_LABEL, STATUS_META, STATUSES } from '@/lib/constants';
import { cn, formatDate, toDateInput } from '@/lib/utils';

type Tab = 'activity' | 'documents';

export default function ApplicationDetailPage() {
  const { id = '' } = useParams();
  const application = useApplication(id);

  if (application.isLoading) return <PageLoader />;
  if (application.error || !application.data) {
    return (
      <div className="space-y-4">
        <ErrorMessage error={application.error ?? new Error('Application not found')} />
        <Link to="/" className="text-sm text-zinc-600 hover:underline">
          ← Back to dashboard
        </Link>
      </div>
    );
  }
  return <ApplicationView key={application.data.id} application={application.data} />;
}

function ApplicationView({ application: a }: { application: ApplicationDetail }) {
  const navigate = useNavigate();
  const confirm = useConfirm();
  const toast = useToast();
  const update = useUpdateApplication();
  const remove = useDeleteApplication();
  const [params, setParams] = useSearchParams();
  const tab = (params.get('tab') as Tab) || 'activity';
  const [preview, setPreview] = useState<DocumentFile | null>(null);
  const [emailOpen, setEmailOpen] = useState(false);
  const [highlight, setHighlight] = useState<string | null>(null);
  const university = a.program.university;

  const setTab = (t: Tab) => setParams(t === 'activity' ? {} : { tab: t }, { replace: true });

  // Jump to a comment: from the Documents tab (state) or from search (?comment=<id>).
  const target = highlight ?? params.get('comment');
  useEffect(() => {
    if (!target || tab !== 'activity') return;
    let attempts = 0;
    const timer = setInterval(() => {
      const el = document.getElementById(`comment-${target}`);
      // The feed may still be loading: retry for a few seconds.
      if (!el && ++attempts < 30) return;
      clearInterval(timer);
      setHighlight(null);
      if (params.has('comment')) {
        const next = new URLSearchParams(params);
        next.delete('comment');
        setParams(next, { replace: true });
      }
      if (!el) return;
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      el.classList.add('ring-2', 'ring-zinc-900/20', 'rounded-lg');
      setTimeout(() => el.classList.remove('ring-2', 'ring-zinc-900/20'), 2000);
    }, 100);
    return () => clearInterval(timer);
  }, [target, tab, params, setParams]);

  const changeStatus = (status: ApplicationStatus) =>
    update.mutate(
      { id: a.id, status },
      {
        onSuccess: () => toast(`Status changed to ${STATUS_META[status].label}`),
        onError: (err) => toast(err.message, 'error'),
      },
    );

  const onDelete = async () => {
    const ok = await confirm({
      title: 'Delete this application?',
      description: `All comments and ${a._count.documents} uploaded file(s) will be permanently deleted. The program stays on the university page.`,
      confirmLabel: 'Delete application',
      destructive: true,
    });
    if (!ok) return;
    await remove.mutateAsync(a.id);
    toast('Application deleted');
    navigate('/');
  };

  return (
    <div>
      <Link
        to="/"
        className="mb-4 inline-flex items-center gap-1 text-sm text-zinc-500 hover:text-zinc-900"
      >
        <ArrowLeft className="h-4 w-4" /> Dashboard
      </Link>
      <PageHeader
        title={a.program.name}
        description={
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <Link
              to={`/universities/${university.id}`}
              className="font-medium text-zinc-700 hover:underline"
            >
              {university.name}
            </Link>
            {(university.city || university.country) && (
              <span>{[university.city, university.country].filter(Boolean).join(', ')}</span>
            )}
            <Badge>{DEGREE_LABEL[a.program.degree]}</Badge>
            <EligibilityBadge eligibility={a.eligibility} />
            {university.portalUrl && (
              <a
                href={university.portalUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 hover:text-zinc-900 hover:underline"
              >
                Portal <ExternalLink className="h-3 w-3" />
              </a>
            )}
          </span>
        }
        actions={
          <>
            <Button variant="secondary" onClick={() => setEmailOpen(true)}>
              <Mail className="h-4 w-4" /> Email
            </Button>
            <Select
              value={a.status}
              onChange={(e) => changeStatus(e.target.value as ApplicationStatus)}
              disabled={update.isPending}
              className="w-auto font-medium"
              aria-label="Application status"
            >
              {STATUSES.map((s) => (
                <option key={s} value={s}>
                  {STATUS_META[s].label}
                </option>
              ))}
            </Select>
            <Button
              variant="ghost"
              onClick={() => void onDelete()}
              aria-label="Delete application"
              title="Delete"
            >
              <Trash2 className="h-4 w-4 text-rose-600" />
            </Button>
          </>
        }
      />

      <div className="-mt-3 mb-5">
        <TagPicker applicationId={a.id} value={a.tags} />
      </div>

      <StatusFunnel status={a.status} onChange={changeStatus} />

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <Tabs
            value={tab}
            onChange={setTab}
            className="mb-4"
            items={[
              {
                value: 'activity',
                label: (
                  <>
                    <MessageSquare className="h-4 w-4" /> Activity
                    <span className="text-xs text-zinc-400">{a._count.comments}</span>
                  </>
                ),
              },
              {
                value: 'documents',
                label: (
                  <>
                    <FileText className="h-4 w-4" /> Documents
                    <span className="text-xs text-zinc-400">{a._count.documents}</span>
                  </>
                ),
              },
            ]}
          />
          {tab === 'activity' ? (
            <ActivityFeed applicationId={a.id} onPreview={setPreview} />
          ) : (
            <DocumentsTab
              applicationId={a.id}
              onPreview={setPreview}
              onShowComment={(commentId) => {
                setTab('activity');
                setHighlight(commentId);
              }}
            />
          )}
        </div>

        <div className="space-y-6">
          {a.status === 'OFFER' && a.relocationChecklist && (
            <RelocationChecklistCard applicationId={a.id} items={a.relocationChecklist} />
          )}
          <DetailsCard application={a} />
          <ProgramCard application={a} />
          <ApplicationScholarshipsCard applicationId={a.id} />
        </div>
      </div>

      <DocumentPreviewDialog doc={preview} onClose={() => setPreview(null)} />
      <EmailTemplatesDialog open={emailOpen} onClose={() => setEmailOpen(false)} application={a} />
    </div>
  );
}

const FUNNEL: ApplicationStatus[] = ['INTERESTED', 'PREPARING', 'APPLIED', 'INTERVIEW'];
const OUTCOMES: ApplicationStatus[] = ['OFFER', 'WAITLISTED', 'REJECTED'];

function StatusFunnel({
  status,
  onChange,
}: {
  status: ApplicationStatus;
  onChange: (s: ApplicationStatus) => void;
}) {
  const reached = (s: ApplicationStatus) =>
    OUTCOMES.includes(status) ? true : FUNNEL.indexOf(s) <= FUNNEL.indexOf(status);
  return (
    <Card className="mb-6 p-2">
      <ol className="flex flex-wrap items-center gap-1">
        {FUNNEL.map((s, i) => (
          <li key={s} className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => onChange(s)}
              className={cn(
                'rounded-md px-3 py-1.5 text-xs font-medium transition-colors',
                s === status
                  ? 'bg-zinc-900 text-white'
                  : reached(s)
                    ? 'bg-zinc-100 text-zinc-800 hover:bg-zinc-200'
                    : 'text-zinc-500 hover:bg-zinc-100',
              )}
            >
              {i + 1}. {STATUS_META[s].label}
            </button>
            <span className="text-zinc-300" aria-hidden>
              →
            </span>
          </li>
        ))}
        {OUTCOMES.map((s) => (
          <li key={s}>
            <button
              type="button"
              onClick={() => onChange(s)}
              className={cn(
                'rounded-md px-3 py-1.5 text-xs font-medium ring-1 ring-inset transition-colors',
                s === status
                  ? STATUS_META[s].className
                  : 'text-zinc-500 ring-transparent hover:bg-zinc-100',
              )}
            >
              {STATUS_META[s].label}
            </button>
          </li>
        ))}
      </ol>
    </Card>
  );
}

function DetailsCard({ application: a }: { application: ApplicationDetail }) {
  const [editing, setEditing] = useState(false);
  const update = useUpdateApplication();
  const toast = useToast();
  const [form, setForm] = useState({
    applicationNumber: '',
    appliedAt: '',
    coordinatorContact: '',
    resultNotes: '',
  });
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) =>
    setForm((f) => ({ ...f, [key]: e.target.value }));

  const startEdit = () => {
    setForm({
      applicationNumber: a.applicationNumber ?? '',
      appliedAt: toDateInput(a.appliedAt),
      coordinatorContact: a.coordinatorContact ?? '',
      resultNotes: a.resultNotes ?? '',
    });
    setEditing(true);
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    update.mutate(
      { id: a.id, ...form },
      {
        onSuccess: () => {
          setEditing(false);
          toast('Details saved');
        },
      },
    );
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Application details</CardTitle>
        {!editing && (
          <Button size="sm" variant="secondary" onClick={startEdit}>
            <Pencil className="h-3.5 w-3.5" /> Edit
          </Button>
        )}
      </CardHeader>
      <CardContent>
        {editing ? (
          <form onSubmit={submit} className="space-y-3">
            <Field label="Application number" htmlFor="d-num">
              <Input
                id="d-num"
                value={form.applicationNumber}
                onChange={set('applicationNumber')}
                maxLength={200}
              />
            </Field>
            <Field label="Submitted on" htmlFor="d-applied">
              <Input
                id="d-applied"
                type="date"
                value={form.appliedAt}
                onChange={set('appliedAt')}
              />
            </Field>
            <Field label="Coordinator contact" htmlFor="d-contact">
              <Textarea
                id="d-contact"
                value={form.coordinatorContact}
                onChange={set('coordinatorContact')}
                rows={2}
                placeholder="Name, email, phone"
              />
            </Field>
            <Field label="Result notes" htmlFor="d-result">
              <Textarea
                id="d-result"
                value={form.resultNotes}
                onChange={set('resultNotes')}
                rows={3}
              />
            </Field>
            <ErrorMessage error={update.error} />
            <div className="flex justify-end gap-2">
              <Button size="sm" variant="secondary" onClick={() => setEditing(false)}>
                Cancel
              </Button>
              <Button size="sm" type="submit" loading={update.isPending}>
                Save
              </Button>
            </div>
          </form>
        ) : (
          <dl className="space-y-3 text-sm">
            <div>
              <dt className="text-xs text-zinc-500">Status</dt>
              <dd className="mt-0.5">
                <StatusBadge status={a.status} />
              </dd>
            </div>
            <Detail label="Application number" value={a.applicationNumber} />
            <Detail label="Submitted on" value={a.appliedAt ? formatDate(a.appliedAt) : null} />
            <Detail label="Coordinator contact" value={a.coordinatorContact} />
            <Detail label="Result notes" value={a.resultNotes} />
          </dl>
        )}
      </CardContent>
    </Card>
  );
}

function Detail({ label, value }: { label: string; value: string | null }) {
  return (
    <div>
      <dt className="text-xs text-zinc-500">{label}</dt>
      <dd className={cn('whitespace-pre-line', !value && 'text-zinc-400')}>{value || '—'}</dd>
    </div>
  );
}

function ProgramCard({ application: a }: { application: ApplicationDetail }) {
  const p = a.program;
  const update = useUpdateProgram();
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

  return (
    <Card>
      <CardHeader>
        <CardTitle>Program</CardTitle>
        <Link
          to={`/universities/${p.universityId}`}
          className="text-xs text-zinc-500 hover:text-zinc-900 hover:underline"
        >
          Edit on university page
        </Link>
      </CardHeader>
      <CardContent>
        <dl className="space-y-3 text-sm">
          <div>
            <dt className="text-xs text-zinc-500">Deadline</dt>
            <dd>
              <DeadlineText deadline={p.deadline} />
            </dd>
          </div>
          {p.openDate && <Detail label="Applications open" value={formatDate(p.openDate)} />}
          {p.language && <Detail label="Language" value={p.language} />}
          {p.tuitionInfo && <Detail label="Tuition" value={p.tuitionInfo} />}
          {p.scholarshipInfo && <Detail label="Scholarships" value={p.scholarshipInfo} />}
          {p.requirementsNotes && <Detail label="Requirements" value={p.requirementsNotes} />}
        </dl>
        {p.requiredDocs.length > 0 && (
          <div className="mt-4 border-t border-zinc-100 pt-3">
            <div className="mb-2 flex items-center justify-between text-xs text-zinc-500">
              <span>Required documents</span>
              <span className="tabular-nums">
                {done}/{p.requiredDocs.length}
              </span>
            </div>
            <ul className="space-y-1.5">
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
                    <span className={cn(d.completed && 'text-zinc-400 line-through')}>
                      {d.title}
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
