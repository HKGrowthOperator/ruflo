import { NextResponse } from 'next/server';
import { withPaidUser } from '@/lib/api-helpers';
import { extendTodayPlan } from '@/lib/services/plan';

/** Zusatzrunde nach erreichtem Tagesziel. */
export async function POST(): Promise<NextResponse> {
  return withPaidUser(async (user) => ({ added: extendTodayPlan(user.id) }));
}
