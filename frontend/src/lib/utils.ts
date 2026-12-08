import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

const dateFmt = new Intl.DateTimeFormat(undefined, {
  year: 'numeric',
  month: 'short',
  day: 'numeric',
});
const dateTimeFmt = new Intl.DateTimeFormat(undefined, {
  year: 'numeric',
  month: 'short',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

/** Deadlines are stored as UTC midnight; format them in UTC so they don't shift a day. */
const utcDateFmt = new Intl.DateTimeFormat(undefined, {
  year: 'numeric',
  month: 'short',
  day: 'numeric',
  timeZone: 'UTC',
});

export const formatDate = (value?: string | null) =>
  value ? utcDateFmt.format(new Date(value)) : '—';
export const formatLocalDate = (value?: string | null) =>
  value ? dateFmt.format(new Date(value)) : '—';
export const formatDateTime = (value?: string | null) =>
  value ? dateTimeFmt.format(new Date(value)) : '—';

/** "YYYY-MM-DD" for <input type="date">. */
export const toDateInput = (value?: string | null) => (value ? value.slice(0, 10) : '');

/** Whole days from today (UTC) until the given date; negative when in the past. */
export function daysUntil(value?: string | null): number | null {
  if (!value) return null;
  const target = new Date(value);
  const today = new Date();
  const todayUtc = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  const targetUtc = Date.UTC(target.getUTCFullYear(), target.getUTCMonth(), target.getUTCDate());
  return Math.round((targetUtc - todayUtc) / 86_400_000);
}

export function relativeDeadline(value?: string | null): string {
  const days = daysUntil(value);
  if (days === null) return 'No deadline';
  if (days === 0) return 'Due today';
  if (days === 1) return 'Due tomorrow';
  if (days > 1) return `In ${days} days`;
  if (days === -1) return 'Yesterday';
  return `${Math.abs(days)} days ago`;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const ACCEPTED_FILE_TYPES = '.pdf,.docx,.png,.jpg,.jpeg,.txt';
const ACCEPTED_EXTENSIONS = ACCEPTED_FILE_TYPES.split(',');

export function isAcceptedFile(file: File): boolean {
  const name = file.name.toLowerCase();
  return ACCEPTED_EXTENSIONS.some((ext) => name.endsWith(ext));
}
