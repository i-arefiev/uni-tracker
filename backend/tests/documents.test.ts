import { existsSync } from 'node:fs';
import { readdir } from 'node:fs/promises';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { App } from '../src/app.js';
import {
  createApplicationFixture,
  createTestApp,
  multipart,
  registerUser,
  samplePdf,
  samplePng,
  type TestUser,
} from './helpers.js';
import { TEST_UPLOAD_DIR } from './test-env.js';

describe('comments with attachments & documents', () => {
  let app: App;
  let user: TestUser;
  let other: TestUser;

  beforeAll(async () => {
    app = await createTestApp();
    user = await registerUser(app);
    other = await registerUser(app);
  });
  afterAll(async () => {
    await app.close();
  });

  const as = (u: TestUser) => ({ cookie: u.cookie });

  const storedNameOf = async (documentId: string) =>
    (await app.prisma.document.findUniqueOrThrow({ where: { id: documentId } })).storedName;
  const fileOnDisk = (storedName: string) => existsSync(path.join(TEST_UPLOAD_DIR, storedName));

  async function postComment(
    applicationId: string,
    content: string,
    files: Parameters<typeof multipart>[1],
    category = 'TRANSCRIPT',
  ) {
    const body = await multipart({ content, category }, files);
    return app.inject({
      method: 'POST',
      url: `/api/applications/${applicationId}/comments`,
      headers: { ...as(user), ...body.headers },
      payload: body.payload,
    });
  }

  it('posts a plain JSON comment', async () => {
    const { applicationId } = await createApplicationFixture(app, user);
    const res = await app.inject({
      method: 'POST',
      url: `/api/applications/${applicationId}/comments`,
      headers: as(user),
      payload: { content: 'Emailed the coordinator.' },
    });
    expect(res.statusCode).toBe(201);
    expect(res.json()).toMatchObject({ content: 'Emailed the coordinator.', attachments: [] });

    const empty = await app.inject({
      method: 'POST',
      url: `/api/applications/${applicationId}/comments`,
      headers: as(user),
      payload: { content: '   ' },
    });
    expect(empty.statusCode).toBe(400);
  });

  it('uploads files in a comment, lists them in the unified documents view, downloads and deletes them', async () => {
    const { applicationId } = await createApplicationFixture(app, user);

    const res = await postComment(applicationId, 'Uploaded my transcript and a scan', [
      { name: 'Transcript (final).pdf', type: 'application/pdf', content: samplePdf() },
      { name: 'scan.png', type: 'image/png', content: samplePng() },
    ]);
    expect(res.statusCode).toBe(201);
    const comment = res.json();
    expect(comment.attachments).toHaveLength(2);
    expect(comment.attachments[0]).toMatchObject({
      originalName: 'Transcript (final).pdf',
      mimeType: 'application/pdf',
      category: 'TRANSCRIPT',
      commentId: comment.id,
    });
    expect(comment.attachments[0].storedName).toBeUndefined();

    const pdfId: string = comment.attachments[0].id;
    const pngId: string = comment.attachments[1].id;
    const pdfStored = await storedNameOf(pdfId);
    expect(pdfStored).toMatch(/^[0-9a-f-]{36}\.pdf$/);
    expect(fileOnDisk(pdfStored)).toBe(true);

    // A direct upload to the Documents tab.
    const direct = await multipart({ category: 'CV' }, [
      { name: 'cv.txt', type: 'text/plain', content: 'Jane Doe — CV' },
    ]);
    const directRes = await app.inject({
      method: 'POST',
      url: `/api/applications/${applicationId}/documents`,
      headers: { ...as(user), ...direct.headers },
      payload: direct.payload,
    });
    expect(directRes.statusCode).toBe(201);
    expect(directRes.json()[0]).toMatchObject({ category: 'CV', commentId: null });

    // Unified view aggregates comment attachments and direct uploads.
    const docs = await app.inject({
      method: 'GET',
      url: `/api/applications/${applicationId}/documents`,
      headers: as(user),
    });
    expect(docs.statusCode).toBe(200);
    const list = docs.json() as Array<{
      id: string;
      source: string;
      comment: { id: string } | null;
    }>;
    expect(list).toHaveLength(3);
    expect(list.filter((d) => d.source === 'comment').map((d) => d.comment?.id)).toEqual([
      comment.id,
      comment.id,
    ]);
    expect(list.filter((d) => d.source === 'direct')).toHaveLength(1);

    // The feed includes the attachments.
    const feed = await app.inject({
      method: 'GET',
      url: `/api/applications/${applicationId}/comments`,
      headers: as(user),
    });
    expect(feed.json()[0].attachments).toHaveLength(2);

    // Download keeps the original filename.
    const download = await app.inject({
      method: 'GET',
      url: `/api/documents/${pdfId}/download`,
      headers: as(user),
    });
    expect(download.statusCode).toBe(200);
    expect(download.headers['content-type']).toBe('application/pdf');
    expect(download.headers['content-disposition']).toBe(
      `attachment; filename="Transcript (final).pdf"; filename*=UTF-8''Transcript%20%28final%29.pdf`,
    );
    expect(download.rawPayload.equals(samplePdf())).toBe(true);

    const inline = await app.inject({
      method: 'GET',
      url: `/api/documents/${pngId}/download?inline=true`,
      headers: as(user),
    });
    expect(inline.headers['content-disposition']).toMatch(/^inline;/);

    // Other users cannot see, download or delete the file.
    for (const [method, url] of [
      ['GET', `/api/documents/${pdfId}/download`],
      ['DELETE', `/api/documents/${pdfId}`],
      ['GET', `/api/applications/${applicationId}/documents`],
    ] as const) {
      expect((await app.inject({ method, url, headers: as(other) })).statusCode).toBe(404);
    }
    expect(
      (await app.inject({ method: 'GET', url: `/api/documents/${pdfId}/download` })).statusCode,
    ).toBe(401);

    // Deleting a document removes the DB row and the physical file.
    const del = await app.inject({
      method: 'DELETE',
      url: `/api/documents/${pdfId}`,
      headers: as(user),
    });
    expect(del.statusCode).toBe(204);
    expect(fileOnDisk(pdfStored)).toBe(false);
    expect(await app.prisma.document.findUnique({ where: { id: pdfId } })).toBeNull();
  });

  it('deleting a comment removes its attachments from disk', async () => {
    const { applicationId } = await createApplicationFixture(app, user);
    const res = await postComment(applicationId, 'with file', [
      { name: 'letter.pdf', type: 'application/pdf', content: samplePdf() },
    ]);
    const comment = res.json();
    const stored = await storedNameOf(comment.attachments[0].id);
    expect(fileOnDisk(stored)).toBe(true);

    expect(
      (
        await app.inject({
          method: 'DELETE',
          url: `/api/comments/${comment.id}`,
          headers: as(other),
        })
      ).statusCode,
    ).toBe(404);
    const del = await app.inject({
      method: 'DELETE',
      url: `/api/comments/${comment.id}`,
      headers: as(user),
    });
    expect(del.statusCode).toBe(204);
    expect(fileOnDisk(stored)).toBe(false);
    expect(await app.prisma.document.count({ where: { commentId: comment.id } })).toBe(0);
  });

  it('deleting an application or university removes all of its files', async () => {
    const a = await createApplicationFixture(app, user);
    const first = await postComment(a.applicationId, 'one', [
      { name: 'a.pdf', type: 'application/pdf', content: samplePdf() },
    ]);
    const storedA = await storedNameOf(first.json().attachments[0].id);
    await app.inject({
      method: 'DELETE',
      url: `/api/applications/${a.applicationId}`,
      headers: as(user),
    });
    expect(fileOnDisk(storedA)).toBe(false);

    const b = await createApplicationFixture(app, user);
    const second = await postComment(b.applicationId, 'two', [
      { name: 'b.png', type: 'image/png', content: samplePng() },
    ]);
    const storedB = await storedNameOf(second.json().attachments[0].id);
    await app.inject({
      method: 'DELETE',
      url: `/api/universities/${b.universityId}`,
      headers: as(user),
    });
    expect(fileOnDisk(storedB)).toBe(false);
  });

  it('rejects disallowed, spoofed and oversized files without leaving anything on disk', async () => {
    const { applicationId } = await createApplicationFixture(app, user);
    const before = await readdir(TEST_UPLOAD_DIR);

    const exe = await postComment(applicationId, 'bad', [
      { name: 'virus.exe', type: 'application/octet-stream', content: 'MZ...' },
    ]);
    expect(exe.statusCode).toBe(415);

    const wrongMime = await postComment(applicationId, 'bad', [
      { name: 'page.pdf', type: 'text/html', content: samplePdf() },
    ]);
    expect(wrongMime.statusCode).toBe(415);

    // A valid first file followed by a spoofed one: both must be rolled back.
    const spoofed = await postComment(applicationId, 'bad', [
      { name: 'ok.pdf', type: 'application/pdf', content: samplePdf() },
      { name: 'fake.png', type: 'image/png', content: '<script>alert(1)</script>' },
    ]);
    expect(spoofed.statusCode).toBe(415);
    expect(spoofed.json().code).toBe('INVALID_FILE_CONTENT');

    const big = Buffer.concat([samplePdf(), Buffer.alloc(1024 * 1024 + 10, 0x20)]);
    const tooLarge = await postComment(applicationId, 'big', [
      { name: 'huge.pdf', type: 'application/pdf', content: big },
    ]);
    expect(tooLarge.statusCode).toBe(413);

    const traversal = await postComment(applicationId, 'path', [
      { name: '../../etc/passwd.txt', type: 'text/plain', content: 'root:x:0:0' },
    ]);
    expect(traversal.statusCode).toBe(201);
    expect(traversal.json().attachments[0].originalName).toBe('passwd.txt');

    const after = await readdir(TEST_UPLOAD_DIR);
    expect(after.length).toBe(before.length + 1); // only the sanitized .txt was stored
    expect(
      await app.prisma.comment.count({ where: { applicationId, content: { in: ['bad', 'big'] } } }),
    ).toBe(0);
  });
});
