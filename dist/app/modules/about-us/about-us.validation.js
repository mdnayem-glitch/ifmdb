"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.AboutUsValidation = void 0;
const zod_1 = require("zod");
const required = zod_1.z.string().trim().min(1, "This field is required");
const link = zod_1.z.object({ label: required, url: required });
const stat = zod_1.z.object({ value: required, label: required });
const card = zod_1.z.object({
    icon: required,
    title: required,
    description: required,
});
exports.AboutUsValidation = zod_1.z.object({
    hero: zod_1.z.object({
        badge: required,
        title: required,
        highlight: required,
        description: required,
        primaryButton: link,
        secondaryButton: link,
    }),
    stats: zod_1.z.array(stat).min(1),
    services: zod_1.z.object({
        badge: required,
        title: required,
        subtitle: required,
        items: zod_1.z.array(card).min(1),
    }),
    mission: zod_1.z.object({
        badge: required,
        title: required,
        description: required,
        note: required,
        values: zod_1.z.array(card).min(1),
    }),
    cta: zod_1.z.object({ title: required, subtitle: required, button: link }),
});
