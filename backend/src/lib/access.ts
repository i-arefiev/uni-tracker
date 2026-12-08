import type { PrismaClient } from '@prisma/client';
import { notFound } from './errors.js';

/*
 * Ownership guards. Every lookup is scoped by userId so that one user can never
 * read or modify another user's data — foreign IDs simply resolve to 404.
 */

export async function requireUniversity(prisma: PrismaClient, userId: string, id: string) {
  const university = await prisma.university.findFirst({ where: { id, userId } });
  if (!university) throw notFound('University');
  return university;
}

export async function requireProgram(prisma: PrismaClient, userId: string, id: string) {
  const program = await prisma.program.findFirst({ where: { id, university: { userId } } });
  if (!program) throw notFound('Program');
  return program;
}

export async function requireApplication(prisma: PrismaClient, userId: string, id: string) {
  const application = await prisma.application.findFirst({ where: { id, userId } });
  if (!application) throw notFound('Application');
  return application;
}

export async function requireComment(prisma: PrismaClient, userId: string, id: string) {
  const comment = await prisma.comment.findFirst({ where: { id, application: { userId } } });
  if (!comment) throw notFound('Comment');
  return comment;
}

export async function requireDocument(prisma: PrismaClient, userId: string, id: string) {
  const document = await prisma.document.findFirst({ where: { id, userId } });
  if (!document) throw notFound('Document');
  return document;
}
