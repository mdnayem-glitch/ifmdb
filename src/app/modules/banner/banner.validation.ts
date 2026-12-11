import { z } from "zod";

export const BANNER_TYPES = [
  "home",
  "film_mart",
  "events",
  "watch_movies",
] as const;
export const BANNER_PLATFORMS = ["web", "mobile", "both"] as const;

const text = (label: string) =>
  z.string().trim().min(1, `${label} is required`);

export const bannerValidation = z.object({
  movieNameImg: text("Movie name image"),
  movieName: text("Movie name"),
  MovieBanner: text("Movie banner"),
  duration: text("Duration"),
  releaseYr: text("Release year"),
  Language: text("Language"),
  certidied: text("Certificate"),
  shortDesc: text("Short description"),
  tags: text("Tags"),
  bannerType: z.enum(BANNER_TYPES).default("home"),
  platform: z.enum(BANNER_PLATFORMS).default("both"),
  isActive: z.boolean().optional(),
  order: z.number().optional(),
});

export const bannerUpdateValidation = bannerValidation.partial().extend({
  bannerType: z.enum(BANNER_TYPES).optional(),
  platform: z.enum(BANNER_PLATFORMS).optional(),
});
