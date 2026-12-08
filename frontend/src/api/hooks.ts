import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from './client';
import type {
  AcademicProfile,
  EmailSnippet,
  Scholarship,
  ScholarshipStatus,
  Application,
  ApplicationDetail,
  ApplicationDocument,
  ApplicationFilters,
  ApplicationListItem,
  ChecklistItem,
  Comment,
  DocumentCategory,
  DocumentFile,
  NotificationSettings,
  NotificationSettingsInput,
  Program,
  SearchResults,
  ServerConfig,
  Tag,
  TagColor,
  TestScore,
  University,
  UniversityDetail,
  UniversityListItem,
  User,
} from './types';

export const qk = {
  me: ['me'] as const,
  config: ['config'] as const,
  universities: (archived: string) => ['universities', archived] as const,
  universitiesAll: ['universities'] as const,
  university: (id: string) => ['university', id] as const,
  applications: (filters?: ApplicationFilters) => ['applications', filters ?? {}] as const,
  applicationsAll: ['applications'] as const,
  application: (id: string) => ['application', id] as const,
  comments: (applicationId: string) => ['comments', applicationId] as const,
  documents: (applicationId: string) => ['documents', applicationId] as const,
  notificationSettings: ['settings', 'notifications'] as const,
  tags: ['tags'] as const,
  search: (q: string) => ['search', q] as const,
  profile: ['profile'] as const,
  scholarships: (filters: ScholarshipFilters = {}) => ['scholarships', filters] as const,
  scholarshipsAll: ['scholarships'] as const,
  snippets: ['snippets'] as const,
};

// ── Auth ─────────────────────────────────────────────────────────────────────

export function useMe() {
  return useQuery({
    queryKey: qk.me,
    queryFn: async () => {
      try {
        return (await api<{ user: User }>('/auth/me')).user;
      } catch {
        return null;
      }
    },
    staleTime: 5 * 60_000,
  });
}

export function useServerConfig() {
  return useQuery({
    queryKey: qk.config,
    queryFn: () => api<ServerConfig>('/auth/config'),
    staleTime: Infinity,
  });
}

export function useLogin() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { email: string; password: string }) =>
      api<{ user: User }>('/auth/login', { method: 'POST', body }),
    onSuccess: (data) => qc.setQueryData(qk.me, data.user),
  });
}

export function useRegister() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { email: string; password: string; name: string }) =>
      api<{ user: User }>('/auth/register', { method: 'POST', body }),
    onSuccess: (data) => qc.setQueryData(qk.me, data.user),
  });
}

export function useLogout() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api<void>('/auth/logout', { method: 'POST' }),
    onSettled: () => {
      qc.clear();
      qc.setQueryData(qk.me, null);
    },
  });
}

// ── Universities ─────────────────────────────────────────────────────────────

export type UniversityInput = Partial<
  Pick<
    University,
    'name' | 'country' | 'city' | 'websiteUrl' | 'portalUrl' | 'priority' | 'notes' | 'isArchived'
  >
>;

export function useUniversities(archived: 'true' | 'false' | 'all' = 'false') {
  return useQuery({
    queryKey: qk.universities(archived),
    queryFn: () => api<UniversityListItem[]>('/universities', { query: { archived } }),
  });
}

export function useUniversity(id: string) {
  return useQuery({
    queryKey: qk.university(id),
    queryFn: () => api<UniversityDetail>(`/universities/${id}`),
    enabled: Boolean(id),
  });
}

function useInvalidateAll() {
  const qc = useQueryClient();
  return () => {
    void qc.invalidateQueries({ queryKey: qk.universitiesAll });
    void qc.invalidateQueries({ queryKey: qk.applicationsAll });
    void qc.invalidateQueries({ queryKey: ['university'] });
    void qc.invalidateQueries({ queryKey: ['application'] });
    // Scholarships show their linked application, which may have changed or been deleted.
    void qc.invalidateQueries({ queryKey: qk.scholarshipsAll });
  };
}

export function useCreateUniversity() {
  const invalidate = useInvalidateAll();
  return useMutation({
    mutationFn: (body: UniversityInput) =>
      api<University>('/universities', { method: 'POST', body }),
    onSuccess: invalidate,
  });
}

export function useUpdateUniversity(id: string) {
  const invalidate = useInvalidateAll();
  return useMutation({
    mutationFn: (body: UniversityInput) =>
      api<University>(`/universities/${id}`, { method: 'PATCH', body }),
    onSuccess: invalidate,
  });
}

export function useArchiveUniversity() {
  const invalidate = useInvalidateAll();
  return useMutation({
    mutationFn: ({ id, archived }: { id: string; archived: boolean }) =>
      api<University>(`/universities/${id}/${archived ? 'archive' : 'unarchive'}`, {
        method: 'POST',
      }),
    onSuccess: invalidate,
  });
}

export function useDeleteUniversity() {
  const invalidate = useInvalidateAll();
  return useMutation({
    mutationFn: (id: string) => api<void>(`/universities/${id}`, { method: 'DELETE' }),
    onSuccess: invalidate,
  });
}

// ── Programs ─────────────────────────────────────────────────────────────────

export type ProgramInput = Partial<
  Omit<Program, 'id' | 'universityId' | 'createdAt' | 'updatedAt' | 'requiredDocs' | 'eligibility'>
> & { requiredDocs?: Array<Partial<ChecklistItem> & { title: string }> };

export function useCreateProgram(universityId: string) {
  const invalidate = useInvalidateAll();
  return useMutation({
    mutationFn: (body: ProgramInput) =>
      api<Program>(`/universities/${universityId}/programs`, { method: 'POST', body }),
    onSuccess: invalidate,
  });
}

export function useUpdateProgram() {
  const invalidate = useInvalidateAll();
  return useMutation({
    mutationFn: ({ id, ...body }: ProgramInput & { id: string }) =>
      api<Program>(`/programs/${id}`, { method: 'PATCH', body }),
    onSuccess: invalidate,
  });
}

export function useDeleteProgram() {
  const invalidate = useInvalidateAll();
  return useMutation({
    mutationFn: (id: string) => api<void>(`/programs/${id}`, { method: 'DELETE' }),
    onSuccess: invalidate,
  });
}

// ── Applications ─────────────────────────────────────────────────────────────

export type ApplicationInput = Partial<
  Pick<
    Application,
    'status' | 'appliedAt' | 'applicationNumber' | 'coordinatorContact' | 'resultNotes'
  >
> & {
  tagIds?: string[];
  relocationChecklist?: Array<Partial<ChecklistItem> & { title: string }>;
};

export function useApplications(filters: ApplicationFilters) {
  return useQuery({
    queryKey: qk.applications(filters),
    queryFn: () =>
      api<ApplicationListItem[]>('/applications', {
        query: {
          status: filters.status,
          country: filters.country,
          q: filters.q,
          includeArchived: filters.includeArchived || undefined,
          tags: filters.tags,
          sort: filters.sort,
        },
      }),
    placeholderData: (prev) => prev,
  });
}

export function useApplication(id: string) {
  return useQuery({
    queryKey: qk.application(id),
    queryFn: () => api<ApplicationDetail>(`/applications/${id}`),
  });
}

export function useCreateApplication() {
  const invalidate = useInvalidateAll();
  return useMutation({
    mutationFn: (body: ApplicationInput & { programId: string }) =>
      api<Application>('/applications', { method: 'POST', body }),
    onSuccess: invalidate,
  });
}

export function useUpdateApplication() {
  const invalidate = useInvalidateAll();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...body }: ApplicationInput & { id: string }) =>
      api<Application>(`/applications/${id}`, { method: 'PATCH', body }),
    onSuccess: (_data, vars) => {
      invalidate();
      // Status changes add an entry to the activity feed; tag usage counts change.
      void qc.invalidateQueries({ queryKey: qk.comments(vars.id) });
      if (vars.tagIds) void qc.invalidateQueries({ queryKey: qk.tags });
    },
  });
}

export function useDeleteApplication() {
  const invalidate = useInvalidateAll();
  return useMutation({
    mutationFn: (id: string) => api<void>(`/applications/${id}`, { method: 'DELETE' }),
    onSuccess: invalidate,
  });
}

// ── Comments & documents ─────────────────────────────────────────────────────

export function useComments(applicationId: string) {
  return useQuery({
    queryKey: qk.comments(applicationId),
    queryFn: () => api<Comment[]>(`/applications/${applicationId}/comments`),
  });
}

export function useDocuments(applicationId: string) {
  return useQuery({
    queryKey: qk.documents(applicationId),
    queryFn: () => api<ApplicationDocument[]>(`/applications/${applicationId}/documents`),
  });
}

function useInvalidateActivity(applicationId: string) {
  const qc = useQueryClient();
  return () => {
    void qc.invalidateQueries({ queryKey: qk.comments(applicationId) });
    void qc.invalidateQueries({ queryKey: qk.documents(applicationId) });
    void qc.invalidateQueries({ queryKey: qk.application(applicationId) });
    void qc.invalidateQueries({ queryKey: qk.applicationsAll });
  };
}

export function useCreateComment(applicationId: string) {
  const invalidate = useInvalidateActivity(applicationId);
  return useMutation({
    mutationFn: ({
      content,
      files,
      category,
    }: {
      content: string;
      files: File[];
      category: DocumentCategory;
    }) => {
      if (files.length === 0) {
        return api<Comment>(`/applications/${applicationId}/comments`, {
          method: 'POST',
          body: { content },
        });
      }
      const form = new FormData();
      form.append('content', content);
      form.append('category', category);
      files.forEach((file) => form.append('files', file, file.name));
      return api<Comment>(`/applications/${applicationId}/comments`, {
        method: 'POST',
        body: form,
      });
    },
    onSuccess: invalidate,
  });
}

export function useUpdateComment(applicationId: string) {
  const invalidate = useInvalidateActivity(applicationId);
  return useMutation({
    mutationFn: ({ id, content }: { id: string; content: string }) =>
      api<Comment>(`/comments/${id}`, { method: 'PATCH', body: { content } }),
    onSuccess: invalidate,
  });
}

export function useDeleteComment(applicationId: string) {
  const invalidate = useInvalidateActivity(applicationId);
  return useMutation({
    mutationFn: (id: string) => api<void>(`/comments/${id}`, { method: 'DELETE' }),
    onSuccess: invalidate,
  });
}

export function useUploadDocuments(applicationId: string) {
  const invalidate = useInvalidateActivity(applicationId);
  return useMutation({
    mutationFn: ({ files, category }: { files: File[]; category: DocumentCategory }) => {
      const form = new FormData();
      form.append('category', category);
      files.forEach((file) => form.append('files', file, file.name));
      return api<DocumentFile[]>(`/applications/${applicationId}/documents`, {
        method: 'POST',
        body: form,
      });
    },
    onSuccess: invalidate,
  });
}

export function useUpdateDocument(applicationId: string) {
  const invalidate = useInvalidateActivity(applicationId);
  return useMutation({
    mutationFn: ({ id, category }: { id: string; category: DocumentCategory }) =>
      api<DocumentFile>(`/documents/${id}`, { method: 'PATCH', body: { category } }),
    onSuccess: invalidate,
  });
}

export function useDeleteDocument(applicationId: string) {
  const invalidate = useInvalidateActivity(applicationId);
  return useMutation({
    mutationFn: (id: string) => api<void>(`/documents/${id}`, { method: 'DELETE' }),
    onSuccess: invalidate,
  });
}

// ── Settings ─────────────────────────────────────────────────────────────────

export function useNotificationSettings() {
  return useQuery({
    queryKey: qk.notificationSettings,
    queryFn: () => api<NotificationSettings>('/settings/notifications'),
  });
}

export function useUpdateNotificationSettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: NotificationSettingsInput) =>
      api<NotificationSettings>('/settings/notifications', { method: 'PUT', body }),
    onSuccess: (data) => qc.setQueryData(qk.notificationSettings, data),
  });
}

export function useSendTestNotification() {
  return useMutation({
    mutationFn: (body: { telegramBotToken?: string; telegramChatId?: string }) =>
      api<{ ok: true }>('/settings/notifications/test', { method: 'POST', body }),
  });
}

export interface TelegramConnectStart {
  botUsername: string;
  botName: string;
  link: string;
  expiresAt: string;
}

export type TelegramConnectCheck =
  | { connected: false }
  | {
      connected: true;
      chatName: string;
      chatUsername: string | null;
      settings: NotificationSettings;
    };

export function useStartTelegramConnect() {
  return useMutation({
    mutationFn: (body: { telegramBotToken?: string }) =>
      api<TelegramConnectStart>('/settings/notifications/connect', { method: 'POST', body }),
  });
}

export function useCheckTelegramConnect() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () =>
      api<TelegramConnectCheck>('/settings/notifications/connect/check', { method: 'POST' }),
    onSuccess: (data) => {
      if (data.connected) qc.setQueryData(qk.notificationSettings, data.settings);
    },
  });
}

// ── Tags ─────────────────────────────────────────────────────────────────────

export function useTags() {
  return useQuery({ queryKey: qk.tags, queryFn: () => api<Tag[]>('/tags') });
}

function useInvalidateTags() {
  const qc = useQueryClient();
  return () => {
    void qc.invalidateQueries({ queryKey: qk.tags });
    void qc.invalidateQueries({ queryKey: qk.applicationsAll });
    void qc.invalidateQueries({ queryKey: ['application'] });
  };
}

export function useCreateTag() {
  const invalidate = useInvalidateTags();
  return useMutation({
    mutationFn: (body: { name: string; color: TagColor }) =>
      api<Tag>('/tags', { method: 'POST', body }),
    onSuccess: invalidate,
  });
}

export function useUpdateTag() {
  const invalidate = useInvalidateTags();
  return useMutation({
    mutationFn: ({ id, ...body }: { id: string; name?: string; color?: TagColor }) =>
      api<Tag>(`/tags/${id}`, { method: 'PATCH', body }),
    onSuccess: invalidate,
  });
}

export function useDeleteTag() {
  const invalidate = useInvalidateTags();
  return useMutation({
    mutationFn: (id: string) => api<void>(`/tags/${id}`, { method: 'DELETE' }),
    onSuccess: invalidate,
  });
}

// ── Search ───────────────────────────────────────────────────────────────────

export function useSearch(q: string) {
  const query = q.trim();
  return useQuery({
    queryKey: qk.search(query),
    queryFn: ({ signal }) => api<SearchResults>('/search', { query: { q: query }, signal }),
    enabled: query.length >= 2,
    placeholderData: (prev) => prev,
    staleTime: 10_000,
  });
}

// ---- Academic profile ----

export type ProfileInput = Partial<Pick<AcademicProfile, 'gpa' | 'gpaScale' | 'notes'>>;
export type TestScoreInput = Partial<
  Omit<TestScore, 'id' | 'createdAt' | 'updatedAt' | 'testDate' | 'expiryDate'>
> & { testDate?: string; expiryDate?: string };

export function useProfile() {
  return useQuery({ queryKey: qk.profile, queryFn: () => api<AcademicProfile>('/profile') });
}

/** Eligibility is computed on the server, so profile changes refresh programs and applications. */
function useInvalidateProfile() {
  const qc = useQueryClient();
  const invalidateAll = useInvalidateAll();
  return () => {
    void qc.invalidateQueries({ queryKey: qk.profile });
    invalidateAll();
  };
}

export function useUpdateProfile() {
  const qc = useQueryClient();
  const invalidateAll = useInvalidateAll();
  return useMutation({
    mutationFn: (body: ProfileInput) => api<AcademicProfile>('/profile', { method: 'PUT', body }),
    onSuccess: (data) => {
      qc.setQueryData(qk.profile, data);
      invalidateAll();
    },
  });
}

export function useSaveTestScore() {
  const invalidate = useInvalidateProfile();
  return useMutation({
    mutationFn: ({ id, ...body }: TestScoreInput & { id?: string }) =>
      id
        ? api<TestScore>(`/profile/test-scores/${id}`, { method: 'PATCH', body })
        : api<TestScore>('/profile/test-scores', { method: 'POST', body }),
    onSuccess: invalidate,
  });
}

export function useDeleteTestScore() {
  const invalidate = useInvalidateProfile();
  return useMutation({
    mutationFn: (id: string) => api<void>(`/profile/test-scores/${id}`, { method: 'DELETE' }),
    onSuccess: invalidate,
  });
}

// ---- Scholarships ----

export interface ScholarshipFilters {
  status?: ScholarshipStatus[];
  applicationId?: string;
}
export type ScholarshipInput = Partial<
  Pick<
    Scholarship,
    'name' | 'provider' | 'amount' | 'deadline' | 'status' | 'url' | 'notes' | 'applicationId'
  >
>;

export function useScholarships(filters: ScholarshipFilters = {}) {
  return useQuery({
    queryKey: qk.scholarships(filters),
    queryFn: () => {
      const params = new URLSearchParams();
      if (filters.status?.length) params.set('status', filters.status.join(','));
      if (filters.applicationId) params.set('applicationId', filters.applicationId);
      const qs = params.toString();
      return api<Scholarship[]>(`/scholarships${qs ? `?${qs}` : ''}`);
    },
  });
}

export function useSaveScholarship() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...body }: ScholarshipInput & { id?: string }) =>
      id
        ? api<Scholarship>(`/scholarships/${id}`, { method: 'PATCH', body })
        : api<Scholarship>('/scholarships', { method: 'POST', body }),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.scholarshipsAll }),
  });
}

export function useDeleteScholarship() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api<void>(`/scholarships/${id}`, { method: 'DELETE' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.scholarshipsAll }),
  });
}

// ---- Email snippets ----

export type SnippetInput = Pick<EmailSnippet, 'title' | 'subject' | 'body'>;

export function useSnippets() {
  return useQuery({ queryKey: qk.snippets, queryFn: () => api<EmailSnippet[]>('/snippets') });
}

export function useSaveSnippet() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...body }: Partial<SnippetInput> & { id?: string }) =>
      id
        ? api<EmailSnippet>(`/snippets/${id}`, { method: 'PATCH', body })
        : api<EmailSnippet>('/snippets', { method: 'POST', body }),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.snippets }),
  });
}

export function useDeleteSnippet() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api<void>(`/snippets/${id}`, { method: 'DELETE' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.snippets }),
  });
}
