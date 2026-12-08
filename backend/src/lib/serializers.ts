import type { Document, User } from '@prisma/client';

export const publicUser = (user: Pick<User, 'id' | 'email' | 'name' | 'createdAt'>) => ({
  id: user.id,
  email: user.email,
  name: user.name,
  createdAt: user.createdAt,
});

/** Documents are returned without their on-disk name. */
export function publicDocument<T extends Document>(doc: T) {
  const { storedName: _storedName, ...rest } = doc;
  return rest;
}
