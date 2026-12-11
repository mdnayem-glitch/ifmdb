"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.advertiseUpdateValidation = exports.advertiseCreateValidation = void 0;
const zod_1 = require("zod");
const text = (label) => zod_1.z.string().trim().min(1, `${label} is required`);
const status = zod_1.z.enum(["active", "inactive"]);
const link = zod_1.z.string().trim().url("Link must be a valid URL");
exports.advertiseCreateValidation = zod_1.z.object({
    title: text("Title"),
    subtitle: text("Subtitle"),
    badge: text("Badge"),
    btntext: text("Button text"),
    image: zod_1.z.string().url("Image must be a valid URL"),
    status: status.optional(),
    link: link.optional(),
});
exports.advertiseUpdateValidation = zod_1.z.object({
    title: text("Title").optional(),
    subtitle: text("Subtitle").optional(),
    badge: text("Badge").optional(),
    btntext: text("Button text").optional(),
    image: zod_1.z.string().url("Image must be a valid URL").optional(),
    status: status.optional(),
    link: link.optional(),
});
