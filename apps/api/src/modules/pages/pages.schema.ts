import { z } from "zod";

export const PageSlugParamSchema = z.object({
  slug: z
    .string()
    .trim()
    .min(1)
    .max(80)
    .regex(/^[a-z0-9-]+$/, "Invalid page slug"),
});
