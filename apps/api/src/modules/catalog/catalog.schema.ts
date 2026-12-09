import { z } from "zod";

export const SlugParamSchema = z.object({
  slug: z.string().trim().min(1).max(300),
});

export const ProductIdParamSchema = z.object({
  productId: z.string().uuid(),
});
