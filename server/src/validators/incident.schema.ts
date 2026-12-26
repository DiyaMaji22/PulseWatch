import { z } from 'zod';

export const incidentNoteSchema = z
  .object({
    text: z.string().trim().min(1).max(1000)
  })
  .strict();
