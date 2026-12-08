import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';

const searchQuery = z.object({
  q: z.string().trim().min(2, 'Type at least 2 characters').max(100),
  limit: z.coerce.number().int().min(1).max(20).default(5),
});

/** A short excerpt of `text` around the first match of `q` (Markdown syntax stripped). */
export function snippet(text: string, q: string, radius = 60): string {
  const plain = text
    .replace(/[#*_`>[\]()~]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  const idx = plain.toLowerCase().indexOf(q.toLowerCase());
  if (idx === -1) return plain.slice(0, radius * 2) + (plain.length > radius * 2 ? '…' : '');
  const start = Math.max(0, idx - radius);
  const end = Math.min(plain.length, idx + q.length + radius);
  return `${start > 0 ? '…' : ''}${plain.slice(start, end)}${end < plain.length ? '…' : ''}`;
}

/** GET /api/search — one query across every kind of record the user owns. */
const searchRoutes: FastifyPluginAsyncZod = async (app) => {
  app.addHook('onRequest', app.authenticate);

  app.get(
    '/',
    {
      schema: {
        tags: ['search'],
        summary: 'Search universities, programs, applications, comments and files',
        description:
          'Case-insensitive substring match. Returns up to `limit` results per group, each scoped to the current user.',
        querystring: searchQuery,
      },
    },
    async (request) => {
      const { q, limit } = request.query;
      const userId = request.user.id;
      const has = { contains: q, mode: 'insensitive' as const };
      const universitySelect = { id: true, name: true } as const;

      const [universities, programs, applications, comments, documents] = await Promise.all([
        app.prisma.university.findMany({
          where: {
            userId,
            OR: [{ name: has }, { city: has }, { country: has }, { notes: has }],
          },
          orderBy: [{ isArchived: 'asc' }, { updatedAt: 'desc' }],
          take: limit,
        }),
        app.prisma.program.findMany({
          where: {
            university: { userId },
            OR: [{ name: has }, { language: has }, { requirementsNotes: has }],
          },
          include: { university: { select: universitySelect } },
          orderBy: { updatedAt: 'desc' },
          take: limit,
        }),
        app.prisma.application.findMany({
          where: {
            userId,
            OR: [
              { applicationNumber: has },
              { coordinatorContact: has },
              { resultNotes: has },
              { program: { name: has } },
              { program: { university: { name: has } } },
              { tags: { some: { name: has } } },
            ],
          },
          include: { program: { include: { university: { select: universitySelect } } } },
          orderBy: { updatedAt: 'desc' },
          take: limit,
        }),
        app.prisma.comment.findMany({
          where: { application: { userId }, isSystem: false, content: has },
          include: {
            application: {
              select: {
                id: true,
                program: { select: { name: true, university: { select: universitySelect } } },
              },
            },
          },
          orderBy: { createdAt: 'desc' },
          take: limit,
        }),
        app.prisma.document.findMany({
          where: { userId, originalName: has },
          include: {
            application: {
              select: {
                id: true,
                program: { select: { name: true, university: { select: universitySelect } } },
              },
            },
          },
          orderBy: { createdAt: 'desc' },
          take: limit,
        }),
      ]);

      return {
        query: q,
        universities: universities.map((u) => ({
          id: u.id,
          name: u.name,
          location: [u.city, u.country].filter(Boolean).join(', ') || null,
          isArchived: u.isArchived,
          snippet:
            u.notes && u.notes.toLowerCase().includes(q.toLowerCase()) ? snippet(u.notes, q) : null,
        })),
        programs: programs.map((p) => ({
          id: p.id,
          name: p.name,
          degree: p.degree,
          deadline: p.deadline,
          universityId: p.university.id,
          universityName: p.university.name,
        })),
        applications: applications.map((a) => ({
          id: a.id,
          status: a.status,
          programName: a.program.name,
          universityName: a.program.university.name,
          applicationNumber: a.applicationNumber,
        })),
        comments: comments.map((c) => ({
          id: c.id,
          applicationId: c.application.id,
          createdAt: c.createdAt,
          snippet: snippet(c.content, q),
          programName: c.application.program.name,
          universityName: c.application.program.university.name,
        })),
        documents: documents.map((d) => ({
          id: d.id,
          applicationId: d.application.id,
          originalName: d.originalName,
          mimeType: d.mimeType,
          category: d.category,
          programName: d.application.program.name,
          universityName: d.application.program.university.name,
        })),
      };
    },
  );
};

export default searchRoutes;
