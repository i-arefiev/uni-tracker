import type { PrismaClient } from '@prisma/client';

export type EligibilityStatus = 'NONE' | 'MEETS' | 'BELOW' | 'INCOMPLETE';
export type CheckResult = 'PASS' | 'FAIL' | 'MISSING';

export interface EligibilityCheck {
  kind: 'GPA' | 'LANGUAGE';
  result: CheckResult;
  /** Human-readable requirement, e.g. "GPA ≥ 3" or "IELTS ≥ 6.5". */
  requirement: string;
  message: string;
}

export interface Eligibility {
  status: EligibilityStatus;
  checks: EligibilityCheck[];
}

export interface ProgramRequirements {
  minGpa: number | null;
  minLanguageTest: string | null;
  minLanguageScore: number | null;
  deadline: Date | null;
}

export interface EligibilityContext {
  gpa: number | null;
  gpaScale: number;
  scores: { testType: string; score: number; expiryDate: Date | null }[];
}

const fmt = (n: number) => String(Math.round(n * 100) / 100);
const normalizeTest = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase();
const utcDay = (d: Date) => Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
const isoDay = (d: Date) => d.toISOString().slice(0, 10);

function checkGpa(minGpa: number, ctx: EligibilityContext): EligibilityCheck {
  const requirement = `GPA ≥ ${fmt(minGpa)}`;
  if (ctx.gpa === null) {
    return { kind: 'GPA', result: 'MISSING', requirement, message: 'Add your GPA to your profile' };
  }
  if (minGpa > ctx.gpaScale) {
    return {
      kind: 'GPA',
      result: 'MISSING',
      requirement,
      message: `The minimum ${fmt(minGpa)} uses a different scale than yours (${fmt(ctx.gpaScale)}), so check it manually`,
    };
  }
  const yours = `${fmt(ctx.gpa)} / ${fmt(ctx.gpaScale)}`;
  return ctx.gpa >= minGpa
    ? { kind: 'GPA', result: 'PASS', requirement, message: `Your GPA ${yours} meets the minimum` }
    : {
        kind: 'GPA',
        result: 'FAIL',
        requirement,
        message: `Your GPA ${yours} is below the minimum`,
      };
}

function checkLanguage(
  test: string,
  minScore: number | null,
  deadline: Date | null,
  ctx: EligibilityContext,
  now: Date,
): EligibilityCheck {
  const name = test.trim();
  const requirement = minScore === null ? name : `${name} ≥ ${fmt(minScore)}`;
  const matching = ctx.scores.filter((s) => normalizeTest(s.testType) === normalizeTest(test));
  if (matching.length === 0) {
    return {
      kind: 'LANGUAGE',
      result: 'MISSING',
      requirement,
      message: `No ${name} score in your profile`,
    };
  }

  // A score must still be valid on the deadline (or today when there is none).
  const reference = utcDay(deadline ?? now);
  const valid = matching.filter((s) => !s.expiryDate || utcDay(s.expiryDate) >= reference);
  if (valid.length === 0) {
    const latest = matching.reduce((a, b) =>
      (a.expiryDate?.getTime() ?? 0) >= (b.expiryDate?.getTime() ?? 0) ? a : b,
    );
    const when = deadline ? 'before the deadline' : 'already';
    return {
      kind: 'LANGUAGE',
      result: 'FAIL',
      requirement,
      message: `Your ${name} score expires ${isoDay(latest.expiryDate!)}, ${when}`,
    };
  }

  const best = Math.max(...valid.map((s) => s.score));
  if (minScore === null) {
    return {
      kind: 'LANGUAGE',
      result: 'PASS',
      requirement,
      message: `You have a valid ${name} score (${fmt(best)})`,
    };
  }
  return best >= minScore
    ? {
        kind: 'LANGUAGE',
        result: 'PASS',
        requirement,
        message: `Your ${name} ${fmt(best)} meets the minimum`,
      }
    : {
        kind: 'LANGUAGE',
        result: 'FAIL',
        requirement,
        message: `Your best ${name} score ${fmt(best)} is below the minimum`,
      };
}

/** Compares a program's minimum requirements with the user's profile. Pure. */
export function evaluateEligibility(
  program: ProgramRequirements,
  ctx: EligibilityContext,
  now: Date = new Date(),
): Eligibility {
  const checks: EligibilityCheck[] = [];
  if (program.minGpa !== null) checks.push(checkGpa(program.minGpa, ctx));
  if (program.minLanguageTest?.trim()) {
    checks.push(
      checkLanguage(program.minLanguageTest, program.minLanguageScore, program.deadline, ctx, now),
    );
  }

  let status: EligibilityStatus = 'NONE';
  if (checks.length > 0) {
    if (checks.some((c) => c.result === 'FAIL')) status = 'BELOW';
    else if (checks.some((c) => c.result === 'MISSING')) status = 'INCOMPLETE';
    else status = 'MEETS';
  }
  return { status, checks };
}

/** Loads what evaluateEligibility needs for one user: one query pair per request. */
export async function loadEligibilityContext(
  prisma: PrismaClient,
  userId: string,
): Promise<EligibilityContext> {
  const [profile, scores] = await Promise.all([
    prisma.academicProfile.findUnique({ where: { userId } }),
    prisma.testScore.findMany({
      where: { userId },
      select: { testType: true, score: true, expiryDate: true },
    }),
  ]);
  return { gpa: profile?.gpa ?? null, gpaScale: profile?.gpaScale ?? 4, scores };
}

/** Returns the program with an `eligibility` field. */
export const withEligibility = <T extends ProgramRequirements>(
  program: T,
  ctx: EligibilityContext,
): T & { eligibility: Eligibility } => ({
  ...program,
  eligibility: evaluateEligibility(program, ctx),
});
