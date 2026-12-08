import {
  BookOpen,
  CornerDownLeft,
  FileText,
  GraduationCap,
  LayoutDashboard,
  Loader2,
  MessageSquare,
  Search,
  Send,
  Settings,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { useSearch } from '@/api/hooks';
import type { SearchResults } from '@/api/types';
import { StatusBadge } from '@/components/badges';
import { DEGREE_LABEL } from '@/lib/constants';
import { cn, formatDate, formatLocalDate } from '@/lib/utils';

interface Item {
  key: string;
  group: string;
  href: string;
  icon: ReactNode;
  title: ReactNode;
  subtitle?: ReactNode;
  trailing?: ReactNode;
}

const QUICK_LINKS: Item[] = [
  {
    key: 'nav-dashboard',
    group: 'Go to',
    href: '/',
    icon: <LayoutDashboard />,
    title: 'Dashboard',
  },
  {
    key: 'nav-board',
    group: 'Go to',
    href: '/?view=board',
    icon: <LayoutDashboard />,
    title: 'Board view',
  },
  {
    key: 'nav-universities',
    group: 'Go to',
    href: '/universities',
    icon: <BookOpen />,
    title: 'Universities',
  },
  { key: 'nav-settings', group: 'Go to', href: '/settings', icon: <Settings />, title: 'Settings' },
];

function toItems(r: SearchResults): Item[] {
  return [
    ...r.universities.map((u) => ({
      key: `u-${u.id}`,
      group: 'Universities',
      href: `/universities/${u.id}`,
      icon: <BookOpen />,
      title: u.name,
      subtitle: u.snippet ?? u.location ?? undefined,
      trailing: u.isArchived ? <span className="text-xs text-zinc-400">archived</span> : undefined,
    })),
    ...r.programs.map((p) => ({
      key: `p-${p.id}`,
      group: 'Programs',
      href: `/universities/${p.universityId}`,
      icon: <GraduationCap />,
      title: p.name,
      subtitle: `${p.universityName} · ${DEGREE_LABEL[p.degree]}${p.deadline ? ` · due ${formatDate(p.deadline)}` : ''}`,
    })),
    ...r.applications.map((a) => ({
      key: `a-${a.id}`,
      group: 'Applications',
      href: `/applications/${a.id}`,
      icon: <Send />,
      title: `${a.universityName} · ${a.programName}`,
      subtitle: a.applicationNumber ? `No. ${a.applicationNumber}` : undefined,
      trailing: <StatusBadge status={a.status} />,
    })),
    ...r.comments.map((c) => ({
      key: `c-${c.id}`,
      group: 'Comments',
      href: `/applications/${c.applicationId}?comment=${c.id}`,
      icon: <MessageSquare />,
      title: c.snippet,
      subtitle: `${c.universityName} · ${c.programName} · ${formatLocalDate(c.createdAt)}`,
    })),
    ...r.documents.map((d) => ({
      key: `d-${d.id}`,
      group: 'Files',
      href: `/applications/${d.applicationId}?tab=documents`,
      icon: <FileText />,
      title: d.originalName,
      subtitle: `${d.universityName} · ${d.programName}`,
    })),
  ];
}

/** Global search modal (⌘K / Ctrl+K). */
export function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) el.showModal();
    if (!open && el.open) el.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onMouseDown={(e) => e.target === ref.current && onClose()}
      aria-label="Search"
      className="mx-auto mt-[12vh] w-[calc(100%-2rem)] max-w-xl overflow-hidden rounded-xl border border-zinc-200 bg-white p-0 shadow-2xl backdrop:bg-zinc-950/40 backdrop:backdrop-blur-[1px]"
    >
      {open && <PaletteBody onClose={onClose} />}
    </dialog>
  );
}

function PaletteBody({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate();
  const [input, setInput] = useState('');
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);

  // Debounce typing.
  useEffect(() => {
    const t = setTimeout(() => setQuery(input.trim()), 180);
    return () => clearTimeout(t);
  }, [input]);

  const search = useSearch(query);
  const searching = query.length >= 2;
  const items = useMemo(
    () => (searching ? (search.data ? toItems(search.data) : []) : QUICK_LINKS),
    [searching, search.data],
  );

  // Reset the highlight whenever the result set changes.
  const [prevItems, setPrevItems] = useState(items);
  if (prevItems !== items) {
    setPrevItems(items);
    setActive(0);
  }

  useEffect(() => {
    listRef.current?.querySelector('[data-active="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  const go = (item: Item | undefined) => {
    if (!item) return;
    onClose();
    navigate(item.href);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((i) => Math.min(i + 1, items.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((i) => Math.max(i - 1, 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      go(items[active]);
    }
  };

  return (
    <div onKeyDown={onKeyDown}>
      <div className="flex items-center gap-3 border-b border-zinc-100 px-4">
        <Search className="h-4 w-4 shrink-0 text-zinc-400" />
        <input
          autoFocus
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Search universities, programs, notes, comments, files…"
          className="h-12 flex-1 bg-transparent text-sm outline-none placeholder:text-zinc-400"
          role="combobox"
          aria-expanded
          aria-controls="palette-results"
          aria-activedescendant={items[active] ? `palette-${items[active].key}` : undefined}
        />
        {search.isFetching && searching && (
          <Loader2 className="h-4 w-4 animate-spin text-zinc-400" />
        )}
        <kbd className="rounded border border-zinc-200 px-1.5 text-[10px] text-zinc-400">Esc</kbd>
      </div>

      <div
        ref={listRef}
        id="palette-results"
        role="listbox"
        className="max-h-[55vh] overflow-y-auto p-2"
      >
        {input.trim().length === 1 && (
          <p className="px-3 py-6 text-center text-sm text-zinc-400">Keep typing…</p>
        )}
        {searching && !search.isFetching && search.data && items.length === 0 && (
          <p className="px-3 py-6 text-center text-sm text-zinc-500">No results for “{query}”.</p>
        )}
        {search.error && searching && (
          <p className="px-3 py-6 text-center text-sm text-rose-600">{search.error.message}</p>
        )}
        {items.map((item, i) => {
          const header = i === 0 || items[i - 1]!.group !== item.group ? item.group : null;
          return (
            <div key={item.key}>
              {header && (
                <div className="px-3 pb-1 pt-2 text-[11px] font-medium uppercase tracking-wide text-zinc-400">
                  {header}
                </div>
              )}
              <div
                id={`palette-${item.key}`}
                role="option"
                aria-selected={i === active}
                data-active={i === active}
                onMouseMove={() => setActive(i)}
                onClick={() => go(item)}
                className={cn(
                  'flex cursor-pointer items-center gap-3 rounded-md px-3 py-2',
                  i === active ? 'bg-zinc-100' : 'hover:bg-zinc-50',
                )}
              >
                <span className="text-zinc-400 [&>svg]:h-4 [&>svg]:w-4">{item.icon}</span>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm text-zinc-900">{item.title}</div>
                  {item.subtitle && (
                    <div className="truncate text-xs text-zinc-500">{item.subtitle}</div>
                  )}
                </div>
                {item.trailing}
                {i === active && <CornerDownLeft className="h-3.5 w-3.5 shrink-0 text-zinc-400" />}
              </div>
            </div>
          );
        })}
      </div>

      <div className="flex items-center gap-4 border-t border-zinc-100 bg-zinc-50/60 px-4 py-2 text-[11px] text-zinc-500">
        <span>
          <Kbd>↑</Kbd> <Kbd>↓</Kbd> navigate
        </span>
        <span>
          <Kbd>↵</Kbd> open
        </span>
        <span>
          <Kbd>Esc</Kbd> close
        </span>
      </div>
    </div>
  );
}

function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="rounded border border-zinc-200 bg-white px-1 font-sans">{children}</kbd>;
}

export const isMac = () =>
  typeof navigator !== 'undefined' &&
  /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
