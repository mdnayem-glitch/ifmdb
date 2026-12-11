import { z } from "zod";

const text = (label: string) =>
  z.string().trim().min(1, `${label} is required`);
const status = z.enum(["active", "inactive"]);
const link = z.string().trim().url("Link must be a valid URL");

export const advertiseCreateValidation = z.object({
  title: text("Title"),
  subtitle: text("Subtitle"),
  badge: text("Badge"),
  btntext: text("Button text"),
  image: z.string().url("Image must be a valid URL"),
  status: status.optional(),
  link: link.optional(),
});

export const advertiseUpdateValidation = z.object({
  title: text("Title").optional(),
  subtitle: text("Subtitle").optional(),
  badge: text("Badge").optional(),
  btntext: text("Button text").optional(),
  image: z.string().url("Image must be a valid URL").optional(),
  status: status.optional(),
  link: link.optional(),
});
