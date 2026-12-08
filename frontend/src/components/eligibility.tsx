import { CircleCheck, CircleHelp, CircleX } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import type { Eligibility, EligibilityCheck, EligibilityStatus } from '@/api/types';
import { cn } from '@/lib/utils';

const META: Record<Exclude<EligibilityStatus, 'NONE'>, { label: string; className: string }> = {
  MEETS: {
    label: 'Meets requirements',
    className: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
  },
  BELOW: { label: 'Below threshold', className: 'bg-amber-50 text-amber-800 ring-amber-200' },
  INCOMPLETE: { label: 'Missing scores', className: 'bg-zinc-50 text-zinc-600 ring-zinc-200' },
};

const CHECK_ICON: Record<
  EligibilityCheck['result'],
  { Icon: typeof CircleCheck; className: string }
> = {
  PASS: { Icon: CircleCheck, className: 'text-emerald-600' },
  FAIL: { Icon: CircleX, className: 'text-amber-600' },
  MISSING: { Icon: CircleHelp, className: 'text-zinc-400' },
};

/**
 * A subtle badge comparing a program's minimum requirements with the user's profile.
 * Click it to see each check. Renders nothing when the program has no requirements.
 */
export function EligibilityBadge({
  eligibility,
  className,
}: {
  eligibility: Eligibility | undefined;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  if (!eligibility || eligibility.status === 'NONE') return null;
  const meta = META[eligibility.status];

  return (
    <span ref={ref} className={cn('relative inline-flex', className)}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        title={eligibility.checks.map((c) => c.message).join('\n')}
        className={cn(
          'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset hover:opacity-80',
          meta.className,
        )}
      >
        {meta.label}
      </button>
      {open && (
        <div
          role="dialog"
          aria-label="Eligibility details"
          className="absolute top-full left-0 z-20 mt-1 w-72 rounded-lg border border-zinc-200 bg-white p-3 text-left shadow-lg"
        >
          <ul className="space-y-2">
            {eligibility.checks.map((c) => {
              const { Icon, className: iconClass } = CHECK_ICON[c.result];
              return (
                <li key={c.kind} className="flex gap-2 text-sm">
                  <Icon className={cn('mt-0.5 h-4 w-4 shrink-0', iconClass)} />
                  <div>
                    <div className="font-medium text-zinc-900">{c.requirement}</div>
                    <div className="text-xs text-zinc-500">{c.message}</div>
                  </div>
                </li>
              );
            })}
          </ul>
          <Link
            to="/settings#profile"
            className="mt-3 block text-xs font-medium text-zinc-600 hover:text-zinc-900"
          >
            Update your profile →
          </Link>
        </div>
      )}
    </span>
  );
}
