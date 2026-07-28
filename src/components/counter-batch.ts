export const FLUSH_AFTER_TAPS = 10;
export const MAX_WEB_BATCH = 25;

export function takeBatch(pending: number) {
  const safePending = Math.max(0, Math.trunc(pending));
  const amount = Math.min(safePending, MAX_WEB_BATCH);
  return { amount, remaining: safePending - amount };
}
