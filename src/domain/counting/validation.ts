import { z } from "zod";

export const recitationInput = z
  .object({
    counterSessionId: z.string().uuid(),
    sequence: z.number().int().positive(),
    amount: z.number().int().min(1).max(25),
    duroodId: z.string().uuid(),
  })
  .strict();

export type RecitationInput = z.infer<typeof recitationInput>;
