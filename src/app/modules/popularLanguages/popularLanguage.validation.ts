import { z } from "zod";

const statusEnum = z.enum(["active", "inactive"], {
  message: "Status must be active or inactive",
});

// The image arrives as a file upload; the controller passes the Cloudinary URL here
export const popularLanguageValidation = z.object({
  title: z.string().trim().min(1, "Title is required"),
  img: z.string().trim().min(1, "Image is required"),
  status: statusEnum.default("active"),
});

// Update: every field optional, but at least one must be sent
export const updatePopularLanguageValidation = z
  .object({
    title: z.string().trim().min(1, "Title is required").optional(),
    img: z.string().trim().min(1, "Image is required").optional(),
    status: statusEnum.optional(),
  })
  .refine((v) => Object.values(v).some((x) => x !== undefined), {
    message: "Nothing to update",
  });
