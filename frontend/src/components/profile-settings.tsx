import { GraduationCap, Languages, Pencil, Plus, Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import {
  useDeleteTestScore,
  useSaveTestScore,
  useUpdateProfile,
  type TestScoreInput,
} from '@/api/hooks';
import type { AcademicProfile, TestScore } from '@/api/types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { useConfirm } from '@/components/ui/confirm';
import { Dialog } from '@/components/ui/dialog';
import { Field, Input, Textarea } from '@/components/ui/input';
import { ErrorMessage } from '@/components/ui/misc';
import { useToast } from '@/components/ui/toast';
import { SUBSCORE_PRESETS, TEST_TYPES } from '@/lib/constants';
import { daysUntil, formatDate, toDateInput } from '@/lib/utils';

const toNumber = (v: string) => (v.trim() === '' ? null : Number(v));

/** Typical validity of common tests, used to suggest an expiry date. */
const VALIDITY_YEARS: Record<string, number> = {
  ielts: 2,
  toefl: 2,
  pte: 2,
  duolingo: 2,
  gre: 5,
  gmat: 5,
};

export function AcademicProfileCard({ profile }: { profile: AcademicProfile }) {
  const toast = useToast();
  const update = useUpdateProfile();
  const [gpa, setGpa] = useState(profile.gpa?.toString() ?? '');
  const [gpaScale, setGpaScale] = useState(profile.gpaScale.toString());
  const [notes, setNotes] = useState(profile.notes ?? '');

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    await update.mutateAsync({ gpa: toNumber(gpa), gpaScale: Number(gpaScale), notes });
    toast('Profile saved');
  };

  return (
    <Card id="profile" className="scroll-mt-20">
      <CardHeader>
        <div className="flex items-center gap-2">
          <GraduationCap className="h-4 w-4 text-zinc-500" />
          <CardTitle>Academic profile</CardTitle>
        </div>
      </CardHeader>
      <CardContent>
        <form onSubmit={(e) => void submit(e).catch(() => undefined)} className="space-y-4">
          <p className="text-sm text-zinc-500">
            Programs with a minimum GPA or language score are compared with this profile, and get a{' '}
            <em>Meets requirements</em> or <em>Below threshold</em> badge.
          </p>
          <div className="grid grid-cols-2 gap-3 sm:max-w-sm">
            <Field label="GPA" htmlFor="pf-gpa">
              <Input
                id="pf-gpa"
                type="number"
                inputMode="decimal"
                min={0}
                max={Number(gpaScale) || undefined}
                step="any"
                value={gpa}
                onChange={(e) => setGpa(e.target.value)}
                placeholder="3.6"
              />
            </Field>
            <Field label="Out of" htmlFor="pf-scale">
              <Input
                id="pf-scale"
                type="number"
                inputMode="decimal"
                min={0.1}
                max={1000}
                step="any"
                value={gpaScale}
                onChange={(e) => setGpaScale(e.target.value)}
                required
              />
            </Field>
          </div>
          <Field
            label="Notes"
            htmlFor="pf-notes"
            hint="Degree, rank, prerequisite courses, anything you want at hand."
          >
            <Textarea
              id="pf-notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={3}
              maxLength={5000}
            />
          </Field>
          <ErrorMessage error={update.error} />
          <div className="flex justify-end">
            <Button type="submit" loading={update.isPending}>
              Save profile
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

export function TestScoresCard({ scores }: { scores: TestScore[] }) {
  const [dialog, setDialog] = useState<{ open: boolean; score?: TestScore }>({ open: false });

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-2">
          <Languages className="h-4 w-4 text-zinc-500" />
          <CardTitle>Test scores</CardTitle>
        </div>
        <Button size="sm" variant="secondary" onClick={() => setDialog({ open: true })}>
          <Plus className="h-3.5 w-3.5" /> Add score
        </Button>
      </CardHeader>
      <CardContent>
        {scores.length === 0 ? (
          <p className="text-sm text-zinc-500">
            No scores yet. Add IELTS, TOEFL, GRE, GMAT or any other test you've taken.
          </p>
        ) : (
          <ul className="divide-y divide-zinc-100">
            {scores.map((s) => (
              <ScoreRow key={s.id} score={s} onEdit={() => setDialog({ open: true, score: s })} />
            ))}
          </ul>
        )}
      </CardContent>
      <Dialog
        open={dialog.open}
        onClose={() => setDialog({ open: false })}
        title={dialog.score ? 'Edit test score' : 'Add test score'}
        className="max-w-lg"
      >
        {dialog.open && (
          <TestScoreForm score={dialog.score} onDone={() => setDialog({ open: false })} />
        )}
      </Dialog>
    </Card>
  );
}

function ScoreRow({ score: s, onEdit }: { score: TestScore; onEdit: () => void }) {
  const confirm = useConfirm();
  const toast = useToast();
  const remove = useDeleteTestScore();
  const days = daysUntil(s.expiryDate);
  const subscores = Object.entries(s.subscores ?? {});

  const onDelete = async () => {
    const ok = await confirm({
      title: `Delete this ${s.testType} score?`,
      confirmLabel: 'Delete',
      destructive: true,
    });
    if (!ok) return;
    await remove.mutateAsync(s.id);
    toast('Score deleted');
  };

  return (
    <li className="flex items-start justify-between gap-3 py-3 first:pt-0 last:pb-0">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-medium text-zinc-900">{s.testType}</span>
          <span className="text-lg font-semibold tabular-nums">{s.score}</span>
          {days !== null && days < 0 && (
            <Badge className="bg-rose-50 text-rose-700 ring-rose-200">Expired</Badge>
          )}
          {days !== null && days >= 0 && days <= 90 && (
            <Badge className="bg-amber-50 text-amber-800 ring-amber-200">Expires soon</Badge>
          )}
        </div>
        {subscores.length > 0 && (
          <div className="mt-0.5 text-xs text-zinc-600 tabular-nums">
            {subscores.map(([k, v]) => `${k} ${v}`).join(' · ')}
          </div>
        )}
        <div className="mt-0.5 text-xs text-zinc-500">
          {[
            s.testDate && `Taken ${formatDate(s.testDate)}`,
            s.expiryDate && `valid until ${formatDate(s.expiryDate)}`,
          ]
            .filter(Boolean)
            .join(', ')}
        </div>
        {s.institutionCodeNotes && (
          <p className="mt-1 text-xs whitespace-pre-line text-zinc-500">{s.institutionCodeNotes}</p>
        )}
      </div>
      <div className="flex shrink-0 items-center">
        <Button size="icon" variant="ghost" onClick={onEdit} aria-label="Edit score" title="Edit">
          <Pencil className="h-3.5 w-3.5" />
        </Button>
        <Button
          size="icon"
          variant="ghost"
          onClick={() => void onDelete().catch((err: Error) => toast(err.message, 'error'))}
          aria-label="Delete score"
          title="Delete"
        >
          <Trash2 className="h-3.5 w-3.5 text-rose-600" />
        </Button>
      </div>
    </li>
  );
}

function addYears(date: string, years: number) {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCFullYear(d.getUTCFullYear() + years);
  return d.toISOString().slice(0, 10);
}

function TestScoreForm({ score, onDone }: { score?: TestScore; onDone: () => void }) {
  const toast = useToast();
  const save = useSaveTestScore();
  const [testType, setTestType] = useState(score?.testType ?? '');
  const [value, setValue] = useState(score?.score.toString() ?? '');
  const [testDate, setTestDate] = useState(toDateInput(score?.testDate));
  const [expiryDate, setExpiryDate] = useState(toDateInput(score?.expiryDate));
  const [notes, setNotes] = useState(score?.institutionCodeNotes ?? '');
  const [subs, setSubs] = useState<Record<string, string>>(() =>
    Object.fromEntries(Object.entries(score?.subscores ?? {}).map(([k, v]) => [k, String(v)])),
  );

  const key = testType.trim().toLowerCase();
  const sections = [
    ...new Set([...(SUBSCORE_PRESETS[key] ?? []), ...Object.keys(score?.subscores ?? {})]),
  ];

  const onTestDate = (v: string) => {
    setTestDate(v);
    // Suggest the usual validity, but never overwrite a date the user entered.
    const years = VALIDITY_YEARS[key];
    if (v && years && !expiryDate) setExpiryDate(addYears(v, years));
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const entries = sections
      .filter((name) => subs[name]?.trim())
      .map((name) => [name, Number(subs[name])] as const);
    const body: TestScoreInput = {
      testType: testType.trim(),
      score: Number(value),
      subscores: entries.length > 0 ? Object.fromEntries(entries) : null,
      testDate,
      expiryDate,
      institutionCodeNotes: notes,
    };
    await save.mutateAsync({ id: score?.id, ...body });
    toast(score ? 'Score updated' : 'Score added');
    onDone();
  };

  return (
    <form onSubmit={(e) => void submit(e).catch(() => undefined)} className="space-y-4">
      <div className="grid grid-cols-2 gap-3">
        <Field label="Test" htmlFor="ts-type">
          <Input
            id="ts-type"
            list="ts-types"
            value={testType}
            onChange={(e) => setTestType(e.target.value)}
            required
            maxLength={40}
            placeholder="IELTS"
            autoFocus
          />
          <datalist id="ts-types">
            {TEST_TYPES.map((t) => (
              <option key={t} value={t} />
            ))}
          </datalist>
        </Field>
        <Field label="Overall score" htmlFor="ts-score">
          <Input
            id="ts-score"
            type="number"
            inputMode="decimal"
            min={0}
            max={1000}
            step="any"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            required
          />
        </Field>
      </div>
      {sections.length > 0 && (
        <fieldset>
          <legend className="mb-1.5 text-sm font-medium text-zinc-700">
            Section scores <span className="font-normal text-zinc-500">· optional</span>
          </legend>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {sections.map((name) => (
              <Field key={name} label={name} htmlFor={`ts-sub-${name}`}>
                <Input
                  id={`ts-sub-${name}`}
                  type="number"
                  inputMode="decimal"
                  min={0}
                  max={1000}
                  step="any"
                  value={subs[name] ?? ''}
                  onChange={(e) => setSubs((s) => ({ ...s, [name]: e.target.value }))}
                />
              </Field>
            ))}
          </div>
        </fieldset>
      )}
      <div className="grid grid-cols-2 gap-3">
        <Field label="Test date" htmlFor="ts-date">
          <Input
            id="ts-date"
            type="date"
            value={testDate}
            onChange={(e) => onTestDate(e.target.value)}
          />
        </Field>
        <Field
          label="Valid until"
          htmlFor="ts-expiry"
          hint={VALIDITY_YEARS[key] ? `Usually ${VALIDITY_YEARS[key]} years` : undefined}
        >
          <Input
            id="ts-expiry"
            type="date"
            value={expiryDate}
            min={testDate || undefined}
            onChange={(e) => setExpiryDate(e.target.value)}
          />
        </Field>
      </div>
      <Field
        label="Score reporting / institution codes"
        htmlFor="ts-notes"
        hint="Where you've sent official scores, institution codes, TRF numbers…"
      >
        <Textarea
          id="ts-notes"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          rows={2}
          maxLength={2000}
        />
      </Field>
      <ErrorMessage error={save.error} />
      <div className="flex justify-end gap-2 pt-2">
        <Button variant="secondary" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" loading={save.isPending}>
          {score ? 'Save changes' : 'Add score'}
        </Button>
      </div>
    </form>
  );
}
