// Changes waiting for confirmation, and the change rate limit. Held in server memory.

export const CARD_LIFETIME_MS = 2 * 60_000;
const LIMIT_WINDOW_MS = 10 * 60_000;
export const CHANGES_PER_WINDOW = 10;

interface Entry<T> {
  userId: string;
  expiresAt: number;
  confirmedOnce: boolean;
  data: T;
}

export type Confirmation<T> = { step: "again" } | { step: "apply"; data: T } | { step: "gone" };

export function createPendingStore<T>(now: () => number = Date.now) {
  const cards = new Map<string, Entry<T>>();
  const applied = new Map<string, number[]>();

  function find(userId: string, id: string): Entry<T> | null {
    const entry = cards.get(id);
    if (!entry || entry.userId !== userId) return null;
    if (now() > entry.expiresAt) {
      cards.delete(id);
      return null;
    }
    return entry;
  }

  return {
    add(userId: string, data: T): string {
      for (const [id, entry] of cards) if (now() > entry.expiresAt) cards.delete(id);
      const id = crypto.randomUUID();
      cards.set(id, { userId, data, expiresAt: now() + CARD_LIFETIME_MS, confirmedOnce: false });
      return id;
    },
    /** The first call only arms the card. The second hands out the change, once. */
    confirm(userId: string, id: string, step: 1 | 2): Confirmation<T> {
      const entry = find(userId, id);
      if (!entry) return { step: "gone" };
      if (step === 1 || !entry.confirmedOnce) {
        entry.confirmedOnce = true;
        return { step: "again" };
      }
      cards.delete(id);
      return { step: "apply", data: entry.data };
    },
    cancel(userId: string, id: string): void {
      if (find(userId, id)) cards.delete(id);
    },
    /** Counts an attempt to save. Returns false once the user is over the limit. */
    allowChange(userId: string): boolean {
      const recent = (applied.get(userId) ?? []).filter((time) => now() - time < LIMIT_WINDOW_MS);
      const allowed = recent.length < CHANGES_PER_WINDOW;
      if (allowed) recent.push(now());
      applied.set(userId, recent);
      return allowed;
    },
  };
}
