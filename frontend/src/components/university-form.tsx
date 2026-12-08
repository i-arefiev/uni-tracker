import { useState, type FormEvent } from 'react';
import { useCreateUniversity, useUpdateUniversity, type UniversityInput } from '@/api/hooks';
import type { Priority, University } from '@/api/types';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Field, Input, Select } from '@/components/ui/input';
import { ErrorMessage } from '@/components/ui/misc';
import { useToast } from '@/components/ui/toast';
import { PRIORITIES, PRIORITY_META } from '@/lib/constants';

interface Props {
  open: boolean;
  onClose: () => void;
  university?: University;
  onCreated?: (u: University) => void;
}

export function UniversityFormDialog({ open, onClose, university, onCreated }: Props) {
  return (
    <Dialog open={open} onClose={onClose} title={university ? 'Edit university' : 'Add university'}>
      {open && <UniversityForm university={university} onDone={onClose} onCreated={onCreated} />}
    </Dialog>
  );
}

function UniversityForm({
  university,
  onDone,
  onCreated,
}: {
  university?: University;
  onDone: () => void;
  onCreated?: (u: University) => void;
}) {
  const toast = useToast();
  const create = useCreateUniversity();
  const update = useUpdateUniversity(university?.id ?? '');
  const mutation = university ? update : create;

  const [form, setForm] = useState({
    name: university?.name ?? '',
    country: university?.country ?? '',
    city: university?.city ?? '',
    websiteUrl: university?.websiteUrl ?? '',
    portalUrl: university?.portalUrl ?? '',
    priority: university?.priority ?? ('MEDIUM' as Priority),
  });
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) =>
    setForm((f) => ({ ...f, [key]: e.target.value }));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const body: UniversityInput = { ...form };
    const result = await mutation.mutateAsync(body);
    toast(university ? 'University updated' : 'University added');
    if (!university) onCreated?.(result);
    onDone();
  };

  return (
    <form onSubmit={(e) => void submit(e).catch(() => undefined)} className="space-y-4">
      <Field label="Name" htmlFor="u-name">
        <Input
          id="u-name"
          value={form.name}
          onChange={set('name')}
          required
          maxLength={200}
          autoFocus
        />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Country" htmlFor="u-country">
          <Input id="u-country" value={form.country} onChange={set('country')} maxLength={100} />
        </Field>
        <Field label="City" htmlFor="u-city">
          <Input id="u-city" value={form.city} onChange={set('city')} maxLength={100} />
        </Field>
      </div>
      <Field label="Website" htmlFor="u-web">
        <Input
          id="u-web"
          type="url"
          value={form.websiteUrl}
          onChange={set('websiteUrl')}
          placeholder="https://"
        />
      </Field>
      <Field label="Application portal" htmlFor="u-portal">
        <Input
          id="u-portal"
          type="url"
          value={form.portalUrl}
          onChange={set('portalUrl')}
          placeholder="https://"
        />
      </Field>
      <Field label="Priority" htmlFor="u-priority">
        <Select id="u-priority" value={form.priority} onChange={set('priority')}>
          {PRIORITIES.map((p) => (
            <option key={p} value={p}>
              {PRIORITY_META[p].label}
            </option>
          ))}
        </Select>
      </Field>
      <ErrorMessage error={mutation.error} />
      <div className="flex justify-end gap-2 pt-2">
        <Button variant="secondary" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" loading={mutation.isPending}>
          {university ? 'Save changes' : 'Add university'}
        </Button>
      </div>
    </form>
  );
}
