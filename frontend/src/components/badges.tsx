import type { ApplicationStatus, Priority } from '@/api/types';
import { Badge } from '@/components/ui/badge';
import { PRIORITY_META, STATUS_META } from '@/lib/constants';
import { cn, daysUntil, formatDate, relativeDeadline } from '@/lib/utils';

export function StatusBadge({
  status,
  className,
}: {
  status: ApplicationStatus;
  className?: string;
}) {
  const meta = STATUS_META[status];
  return (
    <Badge className={cn(meta.className, className)}>
      <span className={cn('h-1.5 w-1.5 rounded-full', meta.dot)} />
      {meta.label}
    </Badge>
  );
}

export function PriorityBadge({ priority }: { priority: Priority }) {
  const meta = PRIORITY_META[priority];
  return <Badge className={meta.className}>{meta.label} priority</Badge>;
}

export function DeadlineText({
  deadline,
  className,
}: {
  deadline: string | null;
  className?: string;
}) {
  const days = daysUntil(deadline);
  const tone =
    days === null
      ? 'text-zinc-400'
      : days < 0
        ? 'text-zinc-400 line-through decoration-zinc-300'
        : days <= 7
          ? 'text-rose-600 font-medium'
          : days <= 30
            ? 'text-amber-700'
            : 'text-zinc-700';
  return (
    <span className={cn('whitespace-nowrap', className)}>
      <span className={tone}>{formatDate(deadline)}</span>
      {deadline && (
        <span className="ml-1.5 text-xs text-zinc-400">{relativeDeadline(deadline)}</span>
      )}
    </span>
  );
}
