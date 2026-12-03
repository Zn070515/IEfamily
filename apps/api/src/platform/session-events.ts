/**
 * Process-local session revocation notifications for long-lived connections.
 * The HTTP guard re-checks token_version per request; sockets need a push so
 * a revoked session cannot keep receiving broadcasts while staying silent.
 */
type Listener = (accountId: string) => void;
const listeners = new Set<Listener>();

export function onSessionRevoked(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function emitSessionRevoked(accountId: string) {
  for (const listener of listeners) {
    try {
      listener(accountId);
    } catch {
      // A broken listener must not block the password change itself.
    }
  }
}
