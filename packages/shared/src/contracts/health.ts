import { z } from 'zod';

/** What a health check answers when it passes. A failing one answers with a problem. */
export const healthSchema = z.object({
  status: z.literal('ok'),
});

export type Health = z.infer<typeof healthSchema>;
