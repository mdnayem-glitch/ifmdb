import { z } from "zod";

const required = z.string().trim().min(1, "This field is required");
const link = z.object({ label: required, url: required });
const stat = z.object({ value: required, label: required });
const card = z.object({
  icon: required,
  title: required,
  description: required,
});

export const AboutUsValidation = z.object({
  hero: z.object({
    badge: required,
    title: required,
    highlight: required,
    description: required,
    primaryButton: link,
    secondaryButton: link,
  }),
  stats: z.array(stat).min(1),
  services: z.object({
    badge: required,
    title: required,
    subtitle: required,
    items: z.array(card).min(1),
  }),
  mission: z.object({
    badge: required,
    title: required,
    description: required,
    note: required,
    values: z.array(card).min(1),
  }),
  cta: z.object({ title: required, subtitle: required, button: link }),
});
