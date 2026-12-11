"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.EventValidation = void 0;
const zod_1 = require("zod");
// Mongo ObjectId (24 hex chars)
const objectIdString = zod_1.z
    .string()
    .regex(/^[0-9a-fA-F]{24}$/, "Invalid ID format");
// Dropdown value: ObjectId string, or "" / null when nothing is selected
const optionalObjectId = zod_1.z
    .union([objectIdString, zod_1.z.literal(""), zod_1.z.null()])
    .optional();
// Section type dropdown
const sectionTypeEnum = zod_1.z.enum(["vertical", "horizontal"]);
// Location validation schema
const locationSchema = zod_1.z.object({
    venueName: zod_1.z.string().min(1, "Venue name is required"),
    address: zod_1.z.string().min(1, "Address is required"),
    city: zod_1.z.string().min(1, "City is required"),
    state: zod_1.z.string().optional(),
    postalCode: zod_1.z.string().optional(),
    latitude: zod_1.z.number().optional(),
    longitude: zod_1.z.number().optional(),
});
// Seat type validation schema
const seatTypeSchema = zod_1.z.object({
    name: zod_1.z.string().min(1, "Seat type name is required"),
    price: zod_1.z.number().min(0, "Price cannot be negative"),
    totalSeats: zod_1.z.number().min(0, "Total seats cannot be negative"),
    availableSeats: zod_1.z.number().min(0, "Available seats cannot be negative"),
});
// Event pass validation schema - grants access to all days of a multi-day event
const eventPassSchema = zod_1.z.object({
    name: zod_1.z.string().min(1, "Event pass name is required"),
    price: zod_1.z.number().min(0, "Price cannot be negative"),
    totalPasses: zod_1.z.number().min(0, "Total passes cannot be negative"),
    availablePasses: zod_1.z.number().min(0, "Available passes cannot be negative"),
    maxPassesPerPerson: zod_1.z.number().min(1).optional(),
    foodIncluded: zod_1.z.boolean().optional(),
    parkingAvailable: zod_1.z.boolean().optional(),
    description: zod_1.z.string().optional(),
});
// Performer validation schema
const performerSchema = zod_1.z.object({
    name: zod_1.z.string().min(1, "Performer name is required"),
    type: zod_1.z.enum(["artist", "comedian", "band", "speaker", "other"]).optional(),
    image: zod_1.z.string().optional(),
    bio: zod_1.z.string().optional(),
});
// Organizer validation schema
const organizerSchema = zod_1.z.object({
    name: zod_1.z.string().min(1, "Organizer name is required"),
    email: zod_1.z.string().email().optional(),
    phone: zod_1.z.string().optional(),
    logo: zod_1.z.string().optional(),
});
// Create event validation
const createEventValidation = zod_1.z.object({
    body: zod_1.z.object({
        title: zod_1.z.string().min(1, "Event title is required"),
        description: zod_1.z.string().min(1, "Event description is required"),
        shortDesc: zod_1.z
            .string()
            .max(300, "Short description cannot exceed 300 characters")
            .optional(),
        eventType: zod_1.z.string().min(1, "Event type is required"),
        category: zod_1.z.string().min(1, "Event category is required"),
        categoryId: zod_1.z.string().optional(),
        eventCategories: zod_1.z
            .array(zod_1.z.string())
            .min(1, "At least one event category is required")
            .optional(),
        eventLanguage: zod_1.z.string().optional().default("English"),
        startDate: zod_1.z.string().refine((date) => !isNaN(Date.parse(date)), {
            message: "Invalid start date format",
        }),
        endDate: zod_1.z
            .string()
            .refine((date) => !isNaN(Date.parse(date)), {
            message: "Invalid end date format",
        })
            .optional(),
        startTime: zod_1.z.string().min(1, "Start time is required"),
        endTime: zod_1.z.string().min(1, "End time is required"),
        location: locationSchema,
        ticketPrice: zod_1.z.number().min(0, "Ticket price cannot be negative"),
        totalSeats: zod_1.z.number().min(1, "Total seats must be at least 1"),
        availableSeats: zod_1.z.number().min(0, "Available seats cannot be negative"),
        seatTypes: zod_1.z.array(seatTypeSchema).optional(),
        eventPasses: zod_1.z.array(eventPassSchema).optional(),
        maxTicketsPerPerson: zod_1.z.number().min(1).optional().default(10),
        posterImage: zod_1.z.string().min(1, "Poster image is required"),
        verticalPoster: zod_1.z.string().optional(),
        videoUrl: zod_1.z.string().optional(),
        cloudflareVideoUid: zod_1.z.string().optional(),
        galleryImages: zod_1.z.array(zod_1.z.string()).optional(),
        performers: zod_1.z.array(performerSchema).optional(),
        organizers: zod_1.z.array(organizerSchema).optional(),
        tags: zod_1.z.array(zod_1.z.string()).optional(),
        status: zod_1.z
            .enum(["upcoming", "ongoing", "completed", "cancelled"])
            .optional(),
        isActive: zod_1.z.boolean().optional(),
        isGovernmentEvent: zod_1.z.boolean().optional(),
        // Home page placement
        homeSection: optionalObjectId,
        homeSectionTitle: optionalObjectId,
        sectionType: sectionTypeEnum.optional(),
        order: zod_1.z.number().int().min(0, "Order cannot be negative").optional(),
        homeBanner: zod_1.z.boolean().optional(),
        // Visibility schedule
        isScheduled: zod_1.z.boolean().optional(),
        visibleFrom: zod_1.z.string().nullable().optional(),
        visibleUntil: zod_1.z.string().nullable().optional(),
        autoDeleteOnExpiry: zod_1.z.boolean().optional(),
    }),
});
// Update event validation
const updateEventValidation = zod_1.z.object({
    body: zod_1.z.object({
        title: zod_1.z.string().min(1, "Event title is required").optional(),
        description: zod_1.z.string().min(1, "Event description is required").optional(),
        shortDesc: zod_1.z
            .string()
            .max(300, "Short description cannot exceed 300 characters")
            .optional(),
        eventType: zod_1.z.string().min(1, "Event type is required").optional(),
        category: zod_1.z.string().min(1, "Event category is required").optional(),
        categoryId: zod_1.z.string().optional(),
        eventCategories: zod_1.z
            .array(zod_1.z.string())
            .min(1, "At least one event category is required")
            .optional(),
        eventLanguage: zod_1.z.string().optional(),
        startDate: zod_1.z
            .string()
            .refine((date) => !isNaN(Date.parse(date)), {
            message: "Invalid start date format",
        })
            .optional(),
        endDate: zod_1.z
            .string()
            .refine((date) => !isNaN(Date.parse(date)), {
            message: "Invalid end date format",
        })
            .optional(),
        startTime: zod_1.z.string().min(1, "Start time is required").optional(),
        endTime: zod_1.z.string().min(1, "End time is required").optional(),
        location: locationSchema.optional(),
        ticketPrice: zod_1.z
            .number()
            .min(0, "Ticket price cannot be negative")
            .optional(),
        totalSeats: zod_1.z.number().min(1, "Total seats must be at least 1").optional(),
        availableSeats: zod_1.z
            .number()
            .min(0, "Available seats cannot be negative")
            .optional(),
        seatTypes: zod_1.z.array(seatTypeSchema).optional(),
        eventPasses: zod_1.z.array(eventPassSchema).optional(),
        maxTicketsPerPerson: zod_1.z.number().min(1).optional(),
        posterImage: zod_1.z.string().min(1, "Poster image is required").optional(),
        verticalPoster: zod_1.z.string().optional(),
        videoUrl: zod_1.z.string().optional(),
        cloudflareVideoUid: zod_1.z.string().optional(),
        galleryImages: zod_1.z.array(zod_1.z.string()).optional(),
        performers: zod_1.z.array(performerSchema).optional(),
        organizers: zod_1.z.array(organizerSchema).optional(),
        tags: zod_1.z.array(zod_1.z.string()).optional(),
        status: zod_1.z
            .enum(["upcoming", "ongoing", "completed", "cancelled"])
            .optional(),
        isActive: zod_1.z.boolean().optional(),
        isGovernmentEvent: zod_1.z.boolean().optional(),
        // Home page placement
        homeSection: optionalObjectId,
        homeSectionTitle: optionalObjectId,
        sectionType: sectionTypeEnum.optional(),
        order: zod_1.z.number().int().min(0, "Order cannot be negative").optional(),
        homeBanner: zod_1.z.boolean().optional(),
        // Visibility schedule
        isScheduled: zod_1.z.boolean().optional(),
        visibleFrom: zod_1.z.string().nullable().optional(),
        visibleUntil: zod_1.z.string().nullable().optional(),
        autoDeleteOnExpiry: zod_1.z.boolean().optional(),
    }),
});
// Get events query validation
const getEventsValidation = zod_1.z.object({
    query: zod_1.z.object({
        page: zod_1.z.string().optional(),
        limit: zod_1.z.string().optional(),
        search: zod_1.z.string().optional(),
        eventType: zod_1.z.string().optional(),
        category: zod_1.z.string().optional(),
        categoryId: zod_1.z.string().optional(),
        eventLanguage: zod_1.z.string().optional(),
        city: zod_1.z.string().optional(),
        status: zod_1.z
            .enum(["upcoming", "ongoing", "completed", "cancelled"])
            .optional(),
        startDate: zod_1.z.string().optional(),
        endDate: zod_1.z.string().optional(),
        minPrice: zod_1.z.string().optional(),
        maxPrice: zod_1.z.string().optional(),
        // Home page filters
        homeSection: zod_1.z.string().optional(),
        homeSectionTitle: zod_1.z.string().optional(),
        sectionType: sectionTypeEnum.optional(),
        homeBanner: zod_1.z.enum(["true", "false"]).optional(),
        vendorOnly: zod_1.z.enum(["true", "false"]).optional(),
        sortBy: zod_1.z
            .enum([
            "title",
            "startDate",
            "ticketPrice",
            "createdAt",
            "totalTicketsSold",
            "order",
        ])
            .optional(),
        sortOrder: zod_1.z.enum(["asc", "desc"]).optional(),
    }),
});
exports.EventValidation = {
    createEventValidation,
    updateEventValidation,
    getEventsValidation,
};
