import { Eye, Pencil } from 'lucide-react';
import { useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Tabs } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/input';
import { cn } from '@/lib/utils';

/** Renders user Markdown safely (react-markdown does not render raw HTML). */
export function MarkdownView({ source, className }: { source: string; className?: string }) {
  return (
    <div
      className={cn(
        'prose prose-sm prose-zinc max-w-none break-words',
        'prose-a:text-zinc-900 prose-a:underline-offset-2 prose-pre:bg-zinc-900 prose-code:before:hidden prose-code:after:hidden',
        className,
      )}
    >
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          a: ({ node: _node, ...props }) => (
            <a {...props} target="_blank" rel="noopener noreferrer" />
          ),
        }}
      >
        {source}
      </ReactMarkdown>
    </div>
  );
}

/** Textarea with a Write / Preview toggle. */
export function MarkdownEditor({
  value,
  onChange,
  placeholder,
  minRows = 10,
  id,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  minRows?: number;
  id?: string;
}) {
  const [mode, setMode] = useState<'write' | 'preview'>('write');
  return (
    <div className="space-y-2">
      <Tabs
        value={mode}
        onChange={setMode}
        items={[
          {
            value: 'write',
            label: (
              <>
                <Pencil className="h-3.5 w-3.5" /> Write
              </>
            ),
          },
          {
            value: 'preview',
            label: (
              <>
                <Eye className="h-3.5 w-3.5" /> Preview
              </>
            ),
          },
        ]}
      />
      {mode === 'write' ? (
        <Textarea
          id={id}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          rows={minRows}
          className="font-mono text-[13px] leading-relaxed"
        />
      ) : (
        <div className="min-h-40 rounded-md border border-zinc-200 bg-white px-4 py-3">
          {value.trim() ? (
            <MarkdownView source={value} />
          ) : (
            <p className="text-sm text-zinc-400">Nothing to preview.</p>
          )}
        </div>
      )}
      <p className="text-xs text-zinc-500">
        Markdown supported: **bold**, _italic_, lists, links, tables, checklists.
      </p>
    </div>
  );
}
