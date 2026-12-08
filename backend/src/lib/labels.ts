import type { ApplicationStatus } from '@prisma/client';

export const STATUS_LABEL: Record<ApplicationStatus, string> = {
  INTERESTED: 'Interested',
  PREPARING: 'Preparing',
  APPLIED: 'Applied',
  INTERVIEW: 'Interview',
  OFFER: 'Offer',
  WAITLISTED: 'Waitlisted',
  REJECTED: 'Rejected',
};
