"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.bannerUpdateValidation = exports.bannerValidation = exports.BANNER_PLATFORMS = exports.BANNER_TYPES = void 0;
const zod_1 = require("zod");
exports.BANNER_TYPES = [
    "home",
    "film_mart",
    "events",
    "watch_movies",
];
exports.BANNER_PLATFORMS = ["web", "mobile", "both"];
const text = (label) => zod_1.z.string().trim().min(1, `${label} is required`);
exports.bannerValidation = zod_1.z.object({
    movieNameImg: text("Movie name image"),
    movieName: text("Movie name"),
    MovieBanner: text("Movie banner"),
    duration: text("Duration"),
    releaseYr: text("Release year"),
    Language: text("Language"),
    certidied: text("Certificate"),
    shortDesc: text("Short description"),
    tags: text("Tags"),
    bannerType: zod_1.z.enum(exports.BANNER_TYPES).default("home"),
    platform: zod_1.z.enum(exports.BANNER_PLATFORMS).default("both"),
    isActive: zod_1.z.boolean().optional(),
    order: zod_1.z.number().optional(),
});
exports.bannerUpdateValidation = exports.bannerValidation.partial().extend({
    bannerType: zod_1.z.enum(exports.BANNER_TYPES).optional(),
    platform: zod_1.z.enum(exports.BANNER_PLATFORMS).optional(),
});
