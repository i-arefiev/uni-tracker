export type Priority = 'LOW' | 'MEDIUM' | 'HIGH';
export type Degree = 'BACHELOR' | 'MASTER' | 'PHD' | 'OTHER';
export type ApplicationStatus =
  'INTERESTED' | 'PREPARING' | 'APPLIED' | 'INTERVIEW' | 'OFFER' | 'WAITLISTED' | 'REJECTED';
export type DocumentCategory =
  | 'CV'
  | 'MOTIVATION_LETTER'
  | 'TRANSCRIPT'
  | 'DIPLOMA'
  | 'LANGUAGE_CERT'
  | 'RECOMMENDATION'
  | 'OTHER';

export interface User {
  id: string;
  email: string;
  name: string;
  createdAt: string;
}

export interface ServerConfig {
  allowRegistration: boolean;
  maxFileSizeMb: number;
  maxFilesPerRequest: number;
}

export interface University {
  id: string;
  userId: string;
  name: string;
  country: string | null;
  city: string | null;
  websiteUrl: string | null;
  portalUrl: string | null;
  priority: Priority;
  notes: string;
  isArchived: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface UniversityListItem extends University {
  programCount: number;
  applicationCount: number;
  nextDeadline: string | null;
}

export interface ChecklistItem {
  id: string;
  title: string;
  completed: boolean;
}

export interface Program {
  id: string;
  universityId: string;
  name: string;
  degree: Degree;
  language: string | null;
  tuitionInfo: string | null;
  scholarshipInfo: string | null;
  openDate: string | null;
  deadline: string | null;
  requirementsNotes: string | null;
  requiredDocs: ChecklistItem[];
  createdAt: string;
  updatedAt: string;
}

export interface Application {
  id: string;
  userId: string;
  programId: string;
  status: ApplicationStatus;
  appliedAt: string | null;
  applicationNumber: string | null;
  coordinatorContact: string | null;
  resultNotes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Counts {
  comments: number;
  documents: number;
}

export interface UniversityDetail extends University {
  programs: Array<Program & { applications: Array<Application & { _count: Counts }> }>;
}

export interface ApplicationListItem extends Application {
  program: Pick<Program, 'id' | 'name' | 'degree' | 'deadline' | 'openDate'> & {
    university: Pick<University, 'id' | 'name' | 'country' | 'city' | 'priority' | 'isArchived'>;
  };
  _count: Counts;
  checklist: { total: number; completed: number };
}

export interface ApplicationDetail extends Application {
  program: Program & { university: University };
  _count: Counts;
}

export interface DocumentFile {
  id: string;
  userId: string;
  applicationId: string;
  commentId: string | null;
  category: DocumentCategory;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  createdAt: string;
}

export interface ApplicationDocument extends DocumentFile {
  source: 'comment' | 'direct';
  comment: { id: string; createdAt: string; excerpt: string } | null;
}

export interface Comment {
  id: string;
  applicationId: string;
  content: string;
  createdAt: string;
  updatedAt: string;
  attachments: DocumentFile[];
}

export interface ApplicationFilters {
  status?: ApplicationStatus[];
  country?: string;
  q?: string;
  includeArchived?: boolean;
  sort?: 'deadline' | 'updated' | 'created' | 'university' | 'status';
}

export interface NotificationSettings {
  telegramEnabled: boolean;
  hasBotToken: boolean;
  telegramBotTokenMasked: string | null;
  botTokenNeedsReentry: boolean;
  telegramChatId: string | null;
  reminderDays: number[];
  notifyOnStatusChange: boolean;
  timezone: string;
  /** Local hour from which the server sends daily reminders. */
  notifyHour: number;
  updatedAt: string | null;
}

export interface NotificationSettingsInput {
  telegramEnabled?: boolean;
  telegramBotToken?: string | null;
  telegramChatId?: string | null;
  reminderDays?: number[];
  notifyOnStatusChange?: boolean;
  timezone?: string;
}
