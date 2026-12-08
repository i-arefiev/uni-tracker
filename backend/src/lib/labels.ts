import type { ApplicationStatus, ScholarshipStatus } from '@prisma/client';

export const STATUS_LABEL: Record<ApplicationStatus, string> = {
  INTERESTED: 'Interested',
  PREPARING: 'Preparing',
  APPLIED: 'Applied',
  INTERVIEW: 'Interview',
  OFFER: 'Offer',
  WAITLISTED: 'Waitlisted',
  REJECTED: 'Rejected',
};

export const SCHOLARSHIP_STATUS_LABEL: Record<ScholarshipStatus, string> = {
  RESEARCHING: 'Researching',
  PREPARING: 'Preparing',
  APPLIED: 'Applied',
  AWARDED: 'Awarded',
  REJECTED: 'Rejected',
};
