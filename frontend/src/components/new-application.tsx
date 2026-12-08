import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useCreateApplication, useUniversities, useUniversity } from '@/api/hooks';
import type { ApplicationStatus } from '@/api/types';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Field, Select } from '@/components/ui/input';
import { ErrorMessage } from '@/components/ui/misc';
import { useToast } from '@/components/ui/toast';
import { DEGREE_LABEL, STATUS_META, STATUSES } from '@/lib/constants';
import { formatDate } from '@/lib/utils';

interface Props {
  open: boolean;
  onClose: () => void;
  /** Pre-select a university (and optionally a program), e.g. from the university page. */
  universityId?: string;
  programId?: string;
}

export function NewApplicationDialog({ open, onClose, universityId, programId }: Props) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="New application"
      description="Track an application for a program."
    >
      {open && (
        <NewApplicationForm onDone={onClose} universityId={universityId} programId={programId} />
      )}
    </Dialog>
  );
}

function NewApplicationForm({
  onDone,
  universityId: initialUni,
  programId: initialProgram,
}: {
  onDone: () => void;
  universityId?: string;
  programId?: string;
}) {
  const navigate = useNavigate();
  const toast = useToast();
  const universities = useUniversities('false');
  const [universityId, setUniversityId] = useState(initialUni ?? '');
  const [programId, setProgramId] = useState(initialProgram ?? '');
  const [status, setStatus] = useState<ApplicationStatus>('INTERESTED');
  const university = useUniversity(universityId);
  const create = useCreateApplication();

  const programs = universityId ? (university.data?.programs ?? []) : [];

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const created = await create.mutateAsync({ programId, status });
    toast('Application created');
    onDone();
    navigate(`/applications/${created.id}`);
  };

  return (
    <form onSubmit={(e) => void submit(e).catch(() => undefined)} className="space-y-4">
      <Field label="University" htmlFor="a-uni">
        <Select
          id="a-uni"
          value={universityId}
          onChange={(e) => {
            setUniversityId(e.target.value);
            setProgramId('');
          }}
          required
        >
          <option value="" disabled>
            {universities.isLoading ? 'Loading…' : 'Select a university'}
          </option>
          {universities.data?.map((u) => (
            <option key={u.id} value={u.id}>
              {u.name}
              {u.country ? ` (${u.country})` : ''}
            </option>
          ))}
        </Select>
      </Field>
      <Field
        label="Program"
        htmlFor="a-program"
        hint={
          universityId && !university.isLoading && programs.length === 0
            ? 'This university has no programs yet — add one on its page first.'
            : undefined
        }
      >
        <Select
          id="a-program"
          value={programId}
          onChange={(e) => setProgramId(e.target.value)}
          required
          disabled={!universityId || programs.length === 0}
        >
          <option value="" disabled>
            Select a program
          </option>
          {programs.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name} · {DEGREE_LABEL[p.degree]}
              {p.deadline ? ` · due ${formatDate(p.deadline)}` : ''}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Initial status" htmlFor="a-status">
        <Select
          id="a-status"
          value={status}
          onChange={(e) => setStatus(e.target.value as ApplicationStatus)}
        >
          {STATUSES.map((s) => (
            <option key={s} value={s}>
              {STATUS_META[s].label}
            </option>
          ))}
        </Select>
      </Field>
      <ErrorMessage error={create.error} />
      <div className="flex justify-end gap-2 pt-2">
        <Button variant="secondary" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" loading={create.isPending} disabled={!programId}>
          Create application
        </Button>
      </div>
    </form>
  );
}
