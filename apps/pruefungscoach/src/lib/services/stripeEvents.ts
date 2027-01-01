/** Verarbeitet geprüfte Stripe-Events: idempotent und ohne verlorene Käufe. */
import type Stripe from 'stripe';
import { getDb } from '../db';
import { grantPaid } from './entitlements';

/** SEPA & Co. melden die Zahlung erst später über async_payment_succeeded. */
const PAYMENT_EVENTS = new Set(['checkout.session.completed', 'checkout.session.async_payment_succeeded']);

/**
 * Event-Vermerk und Freischaltung laufen in einer Transaktion: Scheitert die
 * Freischaltung, bleibt das Event unvermerkt und Stripe stellt es erneut zu.
 * @returns false, wenn das Event bereits verarbeitet war
 */
export function handleStripeEvent(event: Stripe.Event): boolean {
  const db = getDb();
  return db.transaction(() => {
    const inserted = db.prepare('INSERT INTO stripe_events (id, type) VALUES (?, ?) ON CONFLICT(id) DO NOTHING').run(event.id, event.type);
    if (inserted.changes === 0) return false;
    if (!PAYMENT_EVENTS.has(event.type)) return true;

    const session = event.data.object as Stripe.Checkout.Session;
    if (session.payment_status !== 'paid') return true;
    const userId = Number(session.metadata?.userId ?? session.client_reference_id);
    if (!userId) {
      console.error(`[stripe] Bezahlte Session ${session.id} ohne Nutzerbezug – bitte manuell zuordnen`);
      return true;
    }
    grantPaid(userId, {
      source: 'purchase',
      stripeCustomerId: typeof session.customer === 'string' ? session.customer : undefined,
      checkoutSession: session.id,
    });
    return true;
  })();
}
