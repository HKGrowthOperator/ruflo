/** Wird geworfen, wenn eine bezahlpflichtige Funktion ohne Zugang aufgerufen wird. */
export class PaymentRequiredError extends Error {
  constructor() {
    super('Zugang erforderlich');
    this.name = 'PaymentRequiredError';
  }
}

/** Die Aktion passt nicht (mehr) zum aktuellen Stand, z. B. doppelt abgeschickt. */
export class ConflictError extends Error {}
