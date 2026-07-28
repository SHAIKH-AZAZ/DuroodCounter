import { CountError } from "../counting/errors";

export function deviceSequenceDecision(
  lastSequence: bigint,
  submitted: bigint,
  duplicateExists: boolean,
) {
  const nextSequence = lastSequence + 1n;
  if (submitted === nextSequence) {
    return { duplicate: false, nextSequence: nextSequence + 1n };
  }
  if (submitted <= lastSequence && duplicateExists) {
    return { duplicate: true, nextSequence };
  }
  throw new CountError(
    409,
    submitted > nextSequence ? "Sequence gap" : "Sequence conflict",
    submitted > nextSequence
      ? "Send the missing device sequence before continuing."
      : "The device sequence is stale.",
    { nextSequence: nextSequence.toString() },
  );
}
