import { z } from "zod";
import { GUIDE_LIMIT } from "./guideImport";

export const guideFields = z.object({
  title: z.string().trim().min(3).max(150),
  body: z.string().trim().min(20).max(GUIDE_LIMIT),
  guideId: z.string().regex(/^[a-f0-9]{24}$/i).optional(),
});
