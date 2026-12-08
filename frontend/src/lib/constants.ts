import type { ApplicationStatus, Degree, DocumentCategory, Priority } from '@/api/types';

export const STATUSES: ApplicationStatus[] = [
  'INTERESTED',
  'PREPARING',
  'APPLIED',
  'INTERVIEW',
  'OFFER',
  'WAITLISTED',
  'REJECTED',
];

export const STATUS_META: Record<
  ApplicationStatus,
  { label: string; className: string; dot: string }
> = {
  INTERESTED: {
    label: 'Interested',
    className: 'bg-zinc-100 text-zinc-700 ring-zinc-200',
    dot: 'bg-zinc-400',
  },
  PREPARING: {
    label: 'Preparing',
    className: 'bg-amber-50 text-amber-800 ring-amber-200',
    dot: 'bg-amber-500',
  },
  APPLIED: {
    label: 'Applied',
    className: 'bg-sky-50 text-sky-800 ring-sky-200',
    dot: 'bg-sky-500',
  },
  INTERVIEW: {
    label: 'Interview',
    className: 'bg-violet-50 text-violet-800 ring-violet-200',
    dot: 'bg-violet-500',
  },
  OFFER: {
    label: 'Offer',
    className: 'bg-emerald-50 text-emerald-800 ring-emerald-200',
    dot: 'bg-emerald-500',
  },
  WAITLISTED: {
    label: 'Waitlisted',
    className: 'bg-orange-50 text-orange-800 ring-orange-200',
    dot: 'bg-orange-500',
  },
  REJECTED: {
    label: 'Rejected',
    className: 'bg-rose-50 text-rose-800 ring-rose-200',
    dot: 'bg-rose-500',
  },
};

export const DEGREES: Degree[] = ['BACHELOR', 'MASTER', 'PHD', 'OTHER'];
export const DEGREE_LABEL: Record<Degree, string> = {
  BACHELOR: 'Bachelor',
  MASTER: 'Master',
  PHD: 'PhD',
  OTHER: 'Other',
};

export const PRIORITIES: Priority[] = ['HIGH', 'MEDIUM', 'LOW'];
export const PRIORITY_META: Record<Priority, { label: string; className: string }> = {
  HIGH: { label: 'High', className: 'bg-rose-50 text-rose-700 ring-rose-200' },
  MEDIUM: { label: 'Medium', className: 'bg-amber-50 text-amber-700 ring-amber-200' },
  LOW: { label: 'Low', className: 'bg-zinc-100 text-zinc-600 ring-zinc-200' },
};

export const DOCUMENT_CATEGORIES: DocumentCategory[] = [
  'CV',
  'MOTIVATION_LETTER',
  'TRANSCRIPT',
  'DIPLOMA',
  'LANGUAGE_CERT',
  'RECOMMENDATION',
  'OTHER',
];
export const CATEGORY_LABEL: Record<DocumentCategory, string> = {
  CV: 'CV',
  MOTIVATION_LETTER: 'Motivation letter',
  TRANSCRIPT: 'Transcript',
  DIPLOMA: 'Diploma',
  LANGUAGE_CERT: 'Language certificate',
  RECOMMENDATION: 'Recommendation',
  OTHER: 'Other',
};
