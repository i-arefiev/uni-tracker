-- AlterTable
ALTER TABLE "programs" ADD COLUMN     "minGpa" DOUBLE PRECISION,
ADD COLUMN     "minLanguageScore" DOUBLE PRECISION,
ADD COLUMN     "minLanguageTest" TEXT;

-- CreateTable
CREATE TABLE "academic_profiles" (
    "userId" UUID NOT NULL,
    "gpa" DOUBLE PRECISION,
    "gpaScale" DOUBLE PRECISION NOT NULL DEFAULT 4,
    "notes" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "academic_profiles_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "test_scores" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "testType" TEXT NOT NULL,
    "score" DOUBLE PRECISION NOT NULL,
    "subscores" JSONB,
    "testDate" TIMESTAMP(3),
    "expiryDate" TIMESTAMP(3),
    "institutionCodeNotes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "test_scores_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "test_scores_userId_idx" ON "test_scores"("userId");

-- AddForeignKey
ALTER TABLE "academic_profiles" ADD CONSTRAINT "academic_profiles_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "test_scores" ADD CONSTRAINT "test_scores_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

