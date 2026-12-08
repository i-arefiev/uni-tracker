import type { Prisma, PrismaClient } from '@prisma/client';
import type { FastifyBaseLogger } from 'fastify';
import type { StorageService } from './storage.js';

/**
 * Deletes database rows (whose cascades may remove Document rows) and then the
 * physical files that belonged to those documents.
 *
 * `documentWhere` must select every document the cascade is going to delete.
 * File removal happens after the transaction commits so a failed DB delete never
 * leaves records pointing at missing files.
 */
export async function deleteWithFiles(
  prisma: PrismaClient,
  storage: StorageService,
  log: FastifyBaseLogger,
  documentWhere: Prisma.DocumentWhereInput,
  performDelete: (tx: Prisma.TransactionClient) => Promise<unknown>,
): Promise<number> {
  const storedNames = await prisma.$transaction(async (tx) => {
    const docs = await tx.document.findMany({ where: documentWhere, select: { storedName: true } });
    await performDelete(tx);
    return docs.map((d) => d.storedName);
  });

  const failed = await storage.removeMany(storedNames);
  if (failed.length > 0) {
    log.warn({ files: failed }, 'Could not remove some uploaded files from disk');
  }
  return storedNames.length;
}
