import crypto from 'crypto';
import { NextResponse } from 'next/server';
import {
  runHooperRpePurgeBatchCore,
  sanitizeHooperRpeErrorLog,
} from '@/lib/performance/hooper-rpe-governance';

export const dynamic = 'force-dynamic';

function isCronBearerAuthorized(authHeader: string | null, expectedSecret: string | undefined): boolean {
  if (!authHeader || !expectedSecret || expectedSecret.trim().length < 16) {
    return false;
  }
  const expected = `Bearer ${expectedSecret.trim()}`;
  const a = Buffer.from(authHeader);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

async function handleHooperRpePurgeCron(
  request: Request,
  options: { defaultDryRun: boolean; contextTag: string }
) {
  try {
    const authHeader = request.headers.get('authorization');
    if (!isCronBearerAuthorized(authHeader, process.env.CRON_SECRET)) {
      return NextResponse.json({ success: false, error: 'UNAUTHORIZED_CRON' }, { status: 401 });
    }

    const url = new URL(request.url);
    const dryRunParam = url.searchParams.get('dryRun');
    const clubIdParam = url.searchParams.get('clubId');
    const dryRun =
      dryRunParam === 'true'
        ? true
        : dryRunParam === 'false'
        ? false
        : options.defaultDryRun;

    const result = await runHooperRpePurgeBatchCore({
      clubId: clubIdParam || null,
      dryRun,
    });

    return NextResponse.json(
      {
        success: result.success,
        dryRun: result.dryRun,
        evaluatedCount: result.evaluatedCount,
        purgedCount: result.purgedCount,
        failedCount: result.failedCount,
        overdueDetectedCount: result.overdueDetectedCount,
        executedAt: new Date().toISOString(),
      },
      { status: result.success ? 200 : 207 }
    );
  } catch (err) {
    const safeErr = sanitizeHooperRpeErrorLog(options.contextTag, err);
    return NextResponse.json(
      { success: false, errorCode: safeErr.errorCode },
      { status: 500 }
    );
  }
}

/**
 * Cron programado (Vercel Cron invoca GET con Authorization: Bearer CRON_SECRET).
 * - Por defecto ejecuta la purga real (dryRun = false) para garantizar el SLA <= 15 días.
 * - Soporta ?dryRun=true para pruebas manuales sin borrado.
 */
export async function GET(request: Request) {
  return handleHooperRpePurgeCron(request, {
    defaultDryRun: false,
    contextTag: 'CRON_HOOPER_RPE_PURGE_GET',
  });
}

/**
 * Invocación manual / operativa por POST autenticada con Bearer CRON_SECRET.
 * - Conserva dryRun = true por defecto salvo ?dryRun=false explícito.
 */
export async function POST(request: Request) {
  return handleHooperRpePurgeCron(request, {
    defaultDryRun: true,
    contextTag: 'CRON_HOOPER_RPE_PURGE_POST',
  });
}
