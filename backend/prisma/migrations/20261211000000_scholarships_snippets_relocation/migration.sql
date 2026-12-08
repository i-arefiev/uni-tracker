-- CreateEnum
CREATE TYPE "ScholarshipStatus" AS ENUM ('RESEARCHING', 'PREPARING', 'APPLIED', 'AWARDED', 'REJECTED');

-- AlterTable
ALTER TABLE "applications" ADD COLUMN     "relocationChecklist" JSONB;

-- CreateTable
CREATE TABLE "scholarships" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "applicationId" UUID,
    "name" TEXT NOT NULL,
    "provider" TEXT,
    "amount" TEXT,
    "deadline" TIMESTAMP(3),
    "status" "ScholarshipStatus" NOT NULL DEFAULT 'RESEARCHING',
    "url" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "scholarships_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "email_snippets" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "subject" TEXT NOT NULL DEFAULT '',
    "body" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "email_snippets_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "scholarships_userId_deadline_idx" ON "scholarships"("userId", "deadline");

-- CreateIndex
CREATE INDEX "scholarships_applicationId_idx" ON "scholarships"("applicationId");

-- CreateIndex
CREATE INDEX "email_snippets_userId_idx" ON "email_snippets"("userId");

-- AddForeignKey
ALTER TABLE "scholarships" ADD CONSTRAINT "scholarships_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "scholarships" ADD CONSTRAINT "scholarships_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "applications"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "email_snippets" ADD CONSTRAINT "email_snippets_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

