export const STALE_COUNTER_SESSION_DETAIL =
  "This counter session is not available.";

export type StoredCounterState = {
  pending: number;
  sitting: number;
  sessionId?: string;
  csrfToken?: string;
  sequence: number;
};

export function recoverStaleCounterSession(
  state: StoredCounterState,
  error: { status: number; message: string },
) {
  if (
    error.status !== 403 ||
    error.message !== STALE_COUNTER_SESSION_DETAIL
  ) {
    return null;
  }

  return {
    ...state,
    sessionId: undefined,
    csrfToken: undefined,
    sequence: 1,
  };
}
