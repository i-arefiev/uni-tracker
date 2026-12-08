import { useState, type FormEvent } from 'react';
import { useCreateProgram, useUpdateProgram, type ProgramInput } from '@/api/hooks';
import type { Degree, Program } from '@/api/types';
import { ChecklistEditor, type DraftChecklistItem } from '@/components/checklist-editor';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Field, Input, Select, Textarea } from '@/components/ui/input';
import { ErrorMessage } from '@/components/ui/misc';
import { useToast } from '@/components/ui/toast';
import { DEGREE_LABEL, DEGREES, TEST_TYPES } from '@/lib/constants';
import { toDateInput } from '@/lib/utils';

const toNumber = (v: string) => (v.trim() === '' ? null : Number(v));

interface Props {
  open: boolean;
  onClose: () => void;
  universityId: string;
  program?: Program;
}

export function ProgramFormDialog({ open, onClose, universityId, program }: Props) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={program ? 'Edit program' : 'Add program'}
      className="max-w-2xl"
    >
      {open && <ProgramForm universityId={universityId} program={program} onDone={onClose} />}
    </Dialog>
  );
}

function ProgramForm({
  universityId,
  program,
  onDone,
}: {
  universityId: string;
  program?: Program;
  onDone: () => void;
}) {
  const toast = useToast();
  const create = useCreateProgram(universityId);
  const update = useUpdateProgram();
  const mutation = program ? update : create;

  const [form, setForm] = useState({
    name: program?.name ?? '',
    degree: program?.degree ?? ('MASTER' as Degree),
    language: program?.language ?? '',
    openDate: toDateInput(program?.openDate),
    deadline: toDateInput(program?.deadline),
    tuitionInfo: program?.tuitionInfo ?? '',
    scholarshipInfo: program?.scholarshipInfo ?? '',
    requirementsNotes: program?.requirementsNotes ?? '',
    minGpa: program?.minGpa?.toString() ?? '',
    minLanguageTest: program?.minLanguageTest ?? '',
    minLanguageScore: program?.minLanguageScore?.toString() ?? '',
  });
  const [checklist, setChecklist] = useState<DraftChecklistItem[]>(program?.requiredDocs ?? []);
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) =>
    setForm((f) => ({ ...f, [key]: e.target.value }));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const body: ProgramInput = {
      ...form,
      minGpa: toNumber(form.minGpa),
      minLanguageScore: form.minLanguageTest.trim() ? toNumber(form.minLanguageScore) : null,
      requiredDocs: checklist.filter((c) => c.title.trim()),
    };
    if (program) await update.mutateAsync({ id: program.id, ...body });
    else await create.mutateAsync(body);
    toast(program ? 'Program updated' : 'Program added');
    onDone();
  };

  return (
    <form onSubmit={(e) => void submit(e).catch(() => undefined)} className="space-y-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Field label="Program name" htmlFor="p-name" className="sm:col-span-2">
          <Input
            id="p-name"
            value={form.name}
            onChange={set('name')}
            required
            maxLength={200}
            autoFocus
          />
        </Field>
        <Field label="Degree" htmlFor="p-degree">
          <Select id="p-degree" value={form.degree} onChange={set('degree')}>
            {DEGREES.map((d) => (
              <option key={d} value={d}>
                {DEGREE_LABEL[d]}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Field label="Language" htmlFor="p-lang">
          <Input
            id="p-lang"
            value={form.language}
            onChange={set('language')}
            placeholder="English"
          />
        </Field>
        <Field label="Applications open" htmlFor="p-open">
          <Input id="p-open" type="date" value={form.openDate} onChange={set('openDate')} />
        </Field>
        <Field label="Deadline" htmlFor="p-deadline">
          <Input id="p-deadline" type="date" value={form.deadline} onChange={set('deadline')} />
        </Field>
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="Tuition" htmlFor="p-tuition">
          <Textarea
            id="p-tuition"
            value={form.tuitionInfo}
            onChange={set('tuitionInfo')}
            rows={2}
          />
        </Field>
        <Field label="Scholarships" htmlFor="p-scholarship">
          <Textarea
            id="p-scholarship"
            value={form.scholarshipInfo}
            onChange={set('scholarshipInfo')}
            rows={2}
          />
        </Field>
      </div>
      <fieldset>
        <legend className="mb-1.5 text-sm font-medium text-zinc-700">
          Minimum requirements{' '}
          <span className="font-normal text-zinc-500">· optional, compared with your profile</span>
        </legend>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Field label="Min GPA (your scale)" htmlFor="p-min-gpa">
            <Input
              id="p-min-gpa"
              type="number"
              inputMode="decimal"
              min={0}
              max={1000}
              step="any"
              value={form.minGpa}
              onChange={set('minGpa')}
              placeholder="3.0"
            />
          </Field>
          <Field label="Language test" htmlFor="p-min-test">
            <Input
              id="p-min-test"
              list="p-test-types"
              value={form.minLanguageTest}
              onChange={set('minLanguageTest')}
              maxLength={50}
              placeholder="IELTS"
            />
            <datalist id="p-test-types">
              {TEST_TYPES.map((t) => (
                <option key={t} value={t} />
              ))}
            </datalist>
          </Field>
          <Field label="Min score" htmlFor="p-min-score">
            <Input
              id="p-min-score"
              type="number"
              inputMode="decimal"
              min={0}
              max={1000}
              step="any"
              value={form.minLanguageScore}
              onChange={set('minLanguageScore')}
              placeholder="6.5"
              required={false}
              disabled={!form.minLanguageTest.trim()}
            />
          </Field>
        </div>
      </fieldset>
      <Field label="Requirements notes" htmlFor="p-req">
        <Textarea
          id="p-req"
          value={form.requirementsNotes}
          onChange={set('requirementsNotes')}
          rows={3}
          placeholder="GPA, prerequisites, test scores…"
        />
      </Field>
      <Field label="Required documents checklist">
        <ChecklistEditor items={checklist} onChange={setChecklist} />
      </Field>
      <ErrorMessage error={mutation.error} />
      <div className="flex justify-end gap-2 pt-2">
        <Button variant="secondary" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" loading={mutation.isPending}>
          {program ? 'Save changes' : 'Add program'}
        </Button>
      </div>
    </form>
  );
}
