import { NextResponse } from 'next/server';
import type Stripe from 'stripe';
import { verifyWebhook } from '@/lib/payments/stripe';
import { handleStripeEvent } from '@/lib/services/stripeEvents';

/**
 * Stripe-Webhook: schaltet nach erfolgreicher Zahlung den Vollzugang frei.
 * Muss die rohe Body-Bytes lesen (Signaturprüfung) — daher kein JSON-Parsing.
 */
export async function POST(req: Request): Promise<NextResponse> {
  const sig = req.headers.get('stripe-signature');
  if (!sig) return NextResponse.json({ error: 'Signatur fehlt' }, { status: 400 });

  let event: Stripe.Event;
  try {
    const raw = await req.text();
    event = verifyWebhook(raw, sig);
  } catch (err) {
    console.error('[stripe] Webhook-Verifikation fehlgeschlagen:', (err as Error).message);
    return NextResponse.json({ error: 'Ungültige Signatur' }, { status: 400 });
  }

  handleStripeEvent(event);
  return NextResponse.json({ received: true });
}
