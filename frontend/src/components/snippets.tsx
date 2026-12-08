import { Check, Copy, Mail, Pencil, Plus, Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useDeleteSnippet, useMe, useSaveSnippet, useSnippets } from '@/api/hooks';
import type { ApplicationDetail, EmailSnippet } from '@/api/types';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { useConfirm } from '@/components/ui/confirm';
import { Dialog } from '@/components/ui/dialog';
import { Field, Input, Textarea } from '@/components/ui/input';
import { ErrorMessage, Spinner } from '@/components/ui/misc';
import { useToast } from '@/components/ui/toast';
import { DEGREE_LABEL } from '@/lib/constants';
import {
  coordinatorName,
  copyText,
  EXAMPLE_SNIPPETS,
  extractEmail,
  renderTemplate,
  TEMPLATE_VARIABLES,
} from '@/lib/template';
import { cn, formatDate } from '@/lib/utils';

// ---- Settings: manage templates ----

export function SnippetsCard() {
  const snippets = useSnippets();
  const save = useSaveSnippet();
  const toast = useToast();
  const [dialog, setDialog] = useState<{ open: boolean; snippet?: EmailSnippet }>({
    open: false,
  });
  const list = snippets.data ?? [];

  const addExamples = async () => {
    for (const example of EXAMPLE_SNIPPETS) await save.mutateAsync(example);
    toast('Example templates added');
  };

  return (
    <Card id="snippets" className="scroll-mt-20">
      <CardHeader>
        <div className="flex items-center gap-2">
          <Mail className="h-4 w-4 text-zinc-500" />
          <CardTitle>Email templates</CardTitle>
        </div>
        <Button size="sm" variant="secondary" onClick={() => setDialog({ open: true })}>
          <Plus className="h-3.5 w-3.5" /> New template
        </Button>
      </CardHeader>
      <CardContent>
        <ErrorMessage error={snippets.error} />
        {snippets.isLoading ? (
          <Spinner />
        ) : list.length === 0 ? (
          <div className="text-sm text-zinc-500">
            <p>
              Reusable emails to coordinators. Open one from an application page and{' '}
              <Code>{'{{university}}'}</Code>, <Code>{'{{program}}'}</Code> and{' '}
              <Code>{'{{coordinator}}'}</Code> are filled in for you.
            </p>
            <Button
              size="sm"
              variant="secondary"
              className="mt-3"
              loading={save.isPending}
              onClick={() => void addExamples().catch((err: Error) => toast(err.message, 'error'))}
            >
              Add example templates
            </Button>
          </div>
        ) : (
          <ul className="divide-y divide-zinc-100">
            {list.map((s) => (
              <SnippetRow
                key={s.id}
                snippet={s}
                onEdit={() => setDialog({ open: true, snippet: s })}
              />
            ))}
          </ul>
        )}
      </CardContent>
      <Dialog
        open={dialog.open}
        onClose={() => setDialog({ open: false })}
        title={dialog.snippet ? 'Edit template' : 'New template'}
        className="max-w-2xl"
      >
        {dialog.open && (
          <SnippetForm snippet={dialog.snippet} onDone={() => setDialog({ open: false })} />
        )}
      </Dialog>
    </Card>
  );
}

function SnippetRow({ snippet: s, onEdit }: { snippet: EmailSnippet; onEdit: () => void }) {
  const confirm = useConfirm();
  const toast = useToast();
  const remove = useDeleteSnippet();

  const onDelete = async () => {
    const ok = await confirm({
      title: `Delete “${s.title}”?`,
      confirmLabel: 'Delete',
      destructive: true,
    });
    if (!ok) return;
    await remove.mutateAsync(s.id);
    toast('Template deleted');
  };

  return (
    <li className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
      <button type="button" onClick={onEdit} className="min-w-0 text-left">
        <div className="truncate text-sm font-medium hover:underline">{s.title}</div>
        <div className="truncate text-xs text-zinc-500">{s.subject || s.body.split('\n')[0]}</div>
      </button>
      <div className="flex shrink-0">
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
    </li>
  );
}

function SnippetForm({ snippet, onDone }: { snippet?: EmailSnippet; onDone: () => void }) {
  const toast = useToast();
  const save = useSaveSnippet();
  const [title, setTitle] = useState(snippet?.title ?? '');
  const [subject, setSubject] = useState(snippet?.subject ?? '');
  const [body, setBody] = useState(snippet?.body ?? '');

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    await save.mutateAsync({ id: snippet?.id, title, subject, body });
    toast(snippet ? 'Template saved' : 'Template created');
    onDone();
  };

  return (
    <form onSubmit={(e) => void submit(e).catch(() => undefined)} className="space-y-4">
      <Field label="Title" htmlFor="sn-title">
        <Input
          id="sn-title"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          required
          maxLength={120}
          autoFocus
          placeholder="Ask about missing documents"
        />
      </Field>
      <Field label="Subject" htmlFor="sn-subject">
        <Input
          id="sn-subject"
          value={subject}
          onChange={(e) => setSubject(e.target.value)}
          maxLength={300}
          placeholder="Question about the {{program}} application"
        />
      </Field>
      <Field label="Body" htmlFor="sn-body">
        <Textarea
          id="sn-body"
          value={body}
          onChange={(e) => setBody(e.target.value)}
          required
          rows={10}
          maxLength={20_000}
          className="font-mono text-[13px]"
        />
      </Field>
      <details className="text-xs text-zinc-500">
        <summary className="cursor-pointer select-none">Available placeholders</summary>
        <ul className="mt-2 grid gap-1 sm:grid-cols-2">
          {Object.entries(TEMPLATE_VARIABLES).map(([key, desc]) => (
            <li key={key}>
              <Code>{`{{${key}}}`}</Code> {desc}
            </li>
          ))}
        </ul>
      </details>
      <ErrorMessage error={save.error} />
      <div className="flex justify-end gap-2 pt-2">
        <Button variant="secondary" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" loading={save.isPending}>
          {snippet ? 'Save changes' : 'Create template'}
        </Button>
      </div>
    </form>
  );
}

function Code({ children }: { children: React.ReactNode }) {
  return (
    <code className="rounded bg-zinc-100 px-1 py-0.5 text-[12px] text-zinc-800">{children}</code>
  );
}

// ---- Application page: use a template ----

export function EmailTemplatesDialog({
  open,
  onClose,
  application,
}: {
  open: boolean;
  onClose: () => void;
  application: ApplicationDetail;
}) {
  return (
    <Dialog open={open} onClose={onClose} title="Email templates" className="max-w-3xl">
      {open && <TemplatePicker application={application} />}
    </Dialog>
  );
}

function TemplatePicker({ application: a }: { application: ApplicationDetail }) {
  const snippets = useSnippets();
  const { data: me } = useMe();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const list = snippets.data ?? [];
  const selected = list.find((s) => s.id === selectedId) ?? list[0];

  if (snippets.isLoading) return <Spinner />;
  if (list.length === 0) {
    return (
      <div className="py-6 text-center text-sm text-zinc-500">
        <p>You have no email templates yet.</p>
        <Link
          to="/settings#snippets"
          className="mt-2 inline-block font-medium text-zinc-900 hover:underline"
        >
          Create one in Settings →
        </Link>
      </div>
    );
  }

  const values = {
    university: a.program.university.name,
    program: a.program.name,
    coordinator: coordinatorName(a.coordinatorContact),
    degree: DEGREE_LABEL[a.program.degree],
    deadline: a.program.deadline ? formatDate(a.program.deadline) : null,
    applicationNumber: a.applicationNumber,
    name: me?.name,
  };

  return (
    <div className="grid gap-4 sm:grid-cols-[12rem_1fr]">
      <ul className="space-y-0.5 sm:border-r sm:border-zinc-100 sm:pr-3">
        {list.map((s) => (
          <li key={s.id}>
            <button
              type="button"
              onClick={() => setSelectedId(s.id)}
              className={cn(
                'w-full truncate rounded-md px-2.5 py-1.5 text-left text-sm',
                s.id === selected?.id
                  ? 'bg-zinc-900 text-white'
                  : 'text-zinc-700 hover:bg-zinc-100',
              )}
            >
              {s.title}
            </button>
          </li>
        ))}
        <li className="pt-2">
          <Link
            to="/settings#snippets"
            className="px-2.5 text-xs font-medium text-zinc-500 hover:text-zinc-900"
          >
            Manage templates →
          </Link>
        </li>
      </ul>
      {selected && (
        <RenderedTemplate
          key={selected.id}
          snippet={selected}
          values={values}
          email={extractEmail(a.coordinatorContact)}
        />
      )}
    </div>
  );
}

function RenderedTemplate({
  snippet,
  values,
  email,
}: {
  snippet: EmailSnippet;
  values: Parameters<typeof renderTemplate>[1];
  email: string | null;
}) {
  const subject = renderTemplate(snippet.subject, values);
  const body = renderTemplate(snippet.body, values);
  const missing = [...new Set([...subject.missing, ...body.missing])];
  const mailto = email
    ? `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(subject.text)}&body=${encodeURIComponent(body.text)}`
    : null;

  return (
    <div className="min-w-0 space-y-3">
      {missing.length > 0 && (
        <p className="rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-800 ring-1 ring-amber-200 ring-inset">
          No value for {missing.map((m) => `{{${m}}}`).join(', ')}. Fill it in on the application,
          or edit the text after copying.
        </p>
      )}
      {snippet.subject && (
        <div>
          <div className="mb-1 flex items-center justify-between">
            <span className="text-xs font-medium text-zinc-500">Subject</span>
            <CopyButton text={subject.text} label="Copy subject" />
          </div>
          <div className="rounded-md bg-zinc-50 px-3 py-2 text-sm ring-1 ring-zinc-200 ring-inset">
            {subject.text}
          </div>
        </div>
      )}
      <div>
        <div className="mb-1 flex items-center justify-between">
          <span className="text-xs font-medium text-zinc-500">Body</span>
          <CopyButton text={body.text} label="Copy body" />
        </div>
        <div className="max-h-80 overflow-y-auto rounded-md bg-zinc-50 px-3 py-2 text-sm whitespace-pre-wrap ring-1 ring-zinc-200 ring-inset">
          {body.text}
        </div>
      </div>
      <div className="flex flex-wrap justify-end gap-2 pt-1">
        {mailto && (
          <a
            href={mailto}
            className="inline-flex h-9 items-center gap-2 rounded-md bg-white px-4 text-sm font-medium text-zinc-900 shadow-sm ring-1 ring-zinc-200 ring-inset hover:bg-zinc-50"
          >
            <Mail className="h-4 w-4" /> Open in email app
          </a>
        )}
        <CopyButton
          text={snippet.subject ? `${subject.text}\n\n${body.text}` : body.text}
          label="Copy to clipboard"
          primary
        />
      </div>
    </div>
  );
}

function CopyButton({ text, label, primary }: { text: string; label: string; primary?: boolean }) {
  const toast = useToast();
  const [copied, setCopied] = useState(false);

  const onCopy = async () => {
    await copyText(text);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1500);
  };

  const Icon = copied ? Check : Copy;
  return (
    <Button
      size={primary ? 'md' : 'sm'}
      variant={primary ? 'default' : 'ghost'}
      onClick={() => void onCopy().catch((err: Error) => toast(err.message, 'error'))}
    >
      <Icon className={primary ? 'h-4 w-4' : 'h-3.5 w-3.5'} /> {copied ? 'Copied' : label}
    </Button>
  );
}
