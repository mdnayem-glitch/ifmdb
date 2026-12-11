import { z } from "zod";

// Optional http(s) URL; an empty string is allowed so a value can be cleared
const optionalUrl = z
  .string()
  .trim()
  .refine((val) => val === "" || /^https?:\/\/\S+$/.test(val), {
    message: "Invalid URL",
  })
  .optional();

export const generalSettingsValidation = z.object({
  number: z.string().trim().optional(),
  email: z
    .union([z.string().trim().email("Invalid email"), z.literal("")])
    .optional(),
  facebook: optionalUrl,
  instagram: optionalUrl,
  linkedin: optionalUrl,
  twitter: optionalUrl,
  youtube: optionalUrl,
  address: z.string().trim().optional(),
  footercopyright: z.string().trim().optional(),
  googlePlayUrl: optionalUrl,
  applePlayUrl: optionalUrl,
  // logo, favicon, googlePlayImg and applePlayImg come from file uploads (Cloudinary),
  // so they are not validated here
});

export type GeneralSettingsInput = z.infer<typeof generalSettingsValidation>;
