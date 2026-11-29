import { z } from 'zod';

/** Liveness: the process is up and answering. */
export const healthSchema = z.object({
  status: z.literal('ok'),
});

export type Health = z.infer<typeof healthSchema>;
