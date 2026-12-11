"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.generalSettingsValidation = void 0;
const zod_1 = require("zod");
// Optional http(s) URL; an empty string is allowed so a value can be cleared
const optionalUrl = zod_1.z
    .string()
    .trim()
    .refine((val) => val === "" || /^https?:\/\/\S+$/.test(val), {
    message: "Invalid URL",
})
    .optional();
exports.generalSettingsValidation = zod_1.z.object({
    number: zod_1.z.string().trim().optional(),
    email: zod_1.z
        .union([zod_1.z.string().trim().email("Invalid email"), zod_1.z.literal("")])
        .optional(),
    facebook: optionalUrl,
    instagram: optionalUrl,
    linkedin: optionalUrl,
    twitter: optionalUrl,
    youtube: optionalUrl,
    address: zod_1.z.string().trim().optional(),
    footercopyright: zod_1.z.string().trim().optional(),
    googlePlayUrl: optionalUrl,
    applePlayUrl: optionalUrl,
    // logo, favicon, googlePlayImg and applePlayImg come from file uploads (Cloudinary),
    // so they are not validated here
});
