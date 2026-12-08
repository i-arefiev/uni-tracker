import { Award, Plus } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  useApplications,
  useSaveScholarship,
  useScholarships,
  type ScholarshipInput,
} from '@/api/hooks';
import type { Scholarship, ScholarshipStatus } from '@/api/types';
import { DeadlineText } from '@/components/badges';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Field, Input, Select, Textarea } from '@/components/ui/input';
import { ErrorMessage } from '@/components/ui/misc';
import { useToast } from '@/components/ui/toast';
import { SCHOLARSHIP_STATUS_META, SCHOLARSHIP_STATUSES } from '@/lib/constants';
import { cn, toDateInput } from '@/lib/utils';

export function ScholarshipStatusBadge({
  status,
  className,
}: {
  status: ScholarshipStatus;
  className?: string;
}) {
  const meta = SCHOLARSHIP_STATUS_META[status];
  return <Badge className={cn(meta.className, className)}>{meta.label}</Badge>;
}

export function ScholarshipFormDialog({
  open,
  onClose,
  scholarship,
  defaultApplicationId,
}: {
  open: boolean;
  onClose: () => void;
  scholarship?: Scholarship;
  /** Pre-selects the linked application when adding from an application page. */
  defaultApplicationId?: string;
}) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={scholarship ? 'Edit scholarship' : 'Add scholarship'}
      className="max-w-xl"
    >
      {open && (
        <ScholarshipForm
          scholarship={scholarship}
          defaultApplicationId={defaultApplicationId}
          onDone={onClose}
        />
      )}
    </Dialog>
  );
}

function ScholarshipForm({
  scholarship: s,
  defaultApplicationId,
  onDone,
}: {
  scholarship?: Scholarship;
  defaultApplicationId?: string;
  onDone: () => void;
}) {
  const toast = useToast();
  const save = useSaveScholarship();
  const applications = useApplications({ sort: 'university' });
  const [form, setForm] = useState({
    name: s?.name ?? '',
    provider: s?.provider ?? '',
    amount: s?.amount ?? '',
    deadline: toDateInput(s?.deadline),
    status: s?.status ?? ('RESEARCHING' as ScholarshipStatus),
    url: s?.url ?? '',
    notes: s?.notes ?? '',
    applicationId: s ? (s.applicationId ?? '') : (defaultApplicationId ?? ''),
  });
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) =>
    setForm((f) => ({ ...f, [key]: e.target.value }));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const body: ScholarshipInput = { ...form, applicationId: form.applicationId || null };
    await save.mutateAsync({ id: s?.id, ...body });
    toast(s ? 'Scholarship updated' : 'Scholarship added');
    onDone();
  };

  return (
    <form onSubmit={(e) => void submit(e).catch(() => undefined)} className="space-y-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="Name" htmlFor="sc-name">
          <Input
            id="sc-name"
            value={form.name}
            onChange={set('name')}
            required
            maxLength={200}
            autoFocus
            placeholder="DAAD Study Scholarship"
          />
        </Field>
        <Field label="Provider" htmlFor="sc-provider">
          <Input
            id="sc-provider"
            value={form.provider}
            onChange={set('provider')}
            maxLength={200}
            placeholder="DAAD"
          />
        </Field>
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Field label="Amount" htmlFor="sc-amount">
          <Input
            id="sc-amount"
            value={form.amount}
            onChange={set('amount')}
            maxLength={200}
            placeholder="€934/month"
          />
        </Field>
        <Field label="Deadline" htmlFor="sc-deadline">
          <Input id="sc-deadline" type="date" value={form.deadline} onChange={set('deadline')} />
        </Field>
        <Field label="Status" htmlFor="sc-status">
          <Select id="sc-status" value={form.status} onChange={set('status')}>
            {SCHOLARSHIP_STATUSES.map((st) => (
              <option key={st} value={st}>
                {SCHOLARSHIP_STATUS_META[st].label}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <Field label="Link" htmlFor="sc-url">
        <Input
          id="sc-url"
          type="url"
          value={form.url}
          onChange={set('url')}
          placeholder="https://"
        />
      </Field>
      <Field
        label="For application"
        htmlFor="sc-app"
        hint="Optional. Link it if the scholarship belongs to one program."
      >
        <Select id="sc-app" value={form.applicationId} onChange={set('applicationId')}>
          <option value="">Not linked</option>
          {applications.data?.map((a) => (
            <option key={a.id} value={a.id}>
              {a.program.university.name} · {a.program.name}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Notes" htmlFor="sc-notes">
        <Textarea
          id="sc-notes"
          value={form.notes}
          onChange={set('notes')}
          rows={3}
          placeholder="Eligibility, required documents, referees…"
        />
      </Field>
      <ErrorMessage error={save.error} />
      <div className="flex justify-end gap-2 pt-2">
        <Button variant="secondary" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" loading={save.isPending}>
          {s ? 'Save changes' : 'Add scholarship'}
        </Button>
      </div>
    </form>
  );
}

/** Scholarships linked to one application, shown in its sidebar. */
export function ApplicationScholarshipsCard({ applicationId }: { applicationId: string }) {
  const scholarships = useScholarships({ applicationId });
  const [dialog, setDialog] = useState<{ open: boolean; scholarship?: Scholarship }>({
    open: false,
  });
  const list = scholarships.data ?? [];

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-2">
          <Award className="h-4 w-4 text-zinc-500" />
          <CardTitle>Scholarships</CardTitle>
        </div>
        <Button
          size="icon"
          variant="ghost"
          onClick={() => setDialog({ open: true })}
          aria-label="Add scholarship"
          title="Add scholarship"
        >
          <Plus className="h-4 w-4" />
        </Button>
      </CardHeader>
      <CardContent>
        {list.length === 0 ? (
          <p className="text-sm text-zinc-500">
            None linked yet.{' '}
            <Link to="/scholarships" className="font-medium text-zinc-700 hover:underline">
              All scholarships
            </Link>
          </p>
        ) : (
          <ul className="space-y-2.5">
            {list.map((s) => (
              <li key={s.id}>
                <button
                  type="button"
                  onClick={() => setDialog({ open: true, scholarship: s })}
                  className="w-full text-left"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-sm font-medium hover:underline">{s.name}</span>
                    <ScholarshipStatusBadge status={s.status} />
                  </div>
                  <div className="text-xs text-zinc-500">
                    {s.amount && <span className="mr-2">{s.amount}</span>}
                    {s.deadline && <DeadlineText deadline={s.deadline} />}
                  </div>
                </button>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
      <ScholarshipFormDialog
        open={dialog.open}
        onClose={() => setDialog({ open: false })}
        scholarship={dialog.scholarship}
        defaultApplicationId={applicationId}
      />
    </Card>
  );
}
