import { z } from "zod";

// Mongo ObjectId (24 hex chars)
const objectIdString = z
  .string()
  .regex(/^[0-9a-fA-F]{24}$/, "Invalid ID format");

// Dropdown value: ObjectId string, or "" / null when nothing is selected
const optionalObjectId = z
  .union([objectIdString, z.literal(""), z.null()])
  .optional();

// Section type dropdown
const sectionTypeEnum = z.enum(["vertical", "horizontal"]);

// Location validation schema
const locationSchema = z.object({
  venueName: z.string().min(1, "Venue name is required"),
  address: z.string().min(1, "Address is required"),
  city: z.string().min(1, "City is required"),
  state: z.string().optional(),
  postalCode: z.string().optional(),
  latitude: z.number().optional(),
  longitude: z.number().optional(),
});

// Seat type validation schema
const seatTypeSchema = z.object({
  name: z.string().min(1, "Seat type name is required"),
  price: z.number().min(0, "Price cannot be negative"),
  totalSeats: z.number().min(0, "Total seats cannot be negative"),
  availableSeats: z.number().min(0, "Available seats cannot be negative"),
});

// Event pass validation schema - grants access to all days of a multi-day event
const eventPassSchema = z.object({
  name: z.string().min(1, "Event pass name is required"),
  price: z.number().min(0, "Price cannot be negative"),
  totalPasses: z.number().min(0, "Total passes cannot be negative"),
  availablePasses: z.number().min(0, "Available passes cannot be negative"),
  maxPassesPerPerson: z.number().min(1).optional(),
  foodIncluded: z.boolean().optional(),
  parkingAvailable: z.boolean().optional(),
  description: z.string().optional(),
});

// Performer validation schema
const performerSchema = z.object({
  name: z.string().min(1, "Performer name is required"),
  type: z.enum(["artist", "comedian", "band", "speaker", "other"]).optional(),
  image: z.string().optional(),
  bio: z.string().optional(),
});

// Organizer validation schema
const organizerSchema = z.object({
  name: z.string().min(1, "Organizer name is required"),
  email: z.string().email().optional(),
  phone: z.string().optional(),
  logo: z.string().optional(),
});

// Create event validation
const createEventValidation = z.object({
  body: z.object({
    title: z.string().min(1, "Event title is required"),
    description: z.string().min(1, "Event description is required"),
    shortDesc: z
      .string()
      .max(300, "Short description cannot exceed 300 characters")
      .optional(),
    eventType: z.string().min(1, "Event type is required"),
    category: z.string().min(1, "Event category is required"),
    categoryId: z.string().optional(),
    eventCategories: z
      .array(z.string())
      .min(1, "At least one event category is required")
      .optional(),
    eventLanguage: z.string().optional().default("English"),
    startDate: z.string().refine((date) => !isNaN(Date.parse(date)), {
      message: "Invalid start date format",
    }),
    endDate: z
      .string()
      .refine((date) => !isNaN(Date.parse(date)), {
        message: "Invalid end date format",
      })
      .optional(),
    startTime: z.string().min(1, "Start time is required"),
    endTime: z.string().min(1, "End time is required"),
    location: locationSchema,
    ticketPrice: z.number().min(0, "Ticket price cannot be negative"),
    totalSeats: z.number().min(1, "Total seats must be at least 1"),
    availableSeats: z.number().min(0, "Available seats cannot be negative"),
    seatTypes: z.array(seatTypeSchema).optional(),
    eventPasses: z.array(eventPassSchema).optional(),
    maxTicketsPerPerson: z.number().min(1).optional().default(10),
    posterImage: z.string().min(1, "Poster image is required"),
    verticalPoster: z.string().optional(),
    videoUrl: z.string().optional(),
    cloudflareVideoUid: z.string().optional(),
    galleryImages: z.array(z.string()).optional(),
    performers: z.array(performerSchema).optional(),
    organizers: z.array(organizerSchema).optional(),
    tags: z.array(z.string()).optional(),
    status: z
      .enum(["upcoming", "ongoing", "completed", "cancelled"])
      .optional(),
    isActive: z.boolean().optional(),
    isGovernmentEvent: z.boolean().optional(),
    // Home page placement
    homeSection: optionalObjectId,
    homeSectionTitle: optionalObjectId,
    sectionType: sectionTypeEnum.optional(),
    order: z.number().int().min(0, "Order cannot be negative").optional(),
    homeBanner: z.boolean().optional(),
    // Visibility schedule
    isScheduled: z.boolean().optional(),
    visibleFrom: z.string().nullable().optional(),
    visibleUntil: z.string().nullable().optional(),
    autoDeleteOnExpiry: z.boolean().optional(),
  }),
});

// Update event validation
const updateEventValidation = z.object({
  body: z.object({
    title: z.string().min(1, "Event title is required").optional(),
    description: z.string().min(1, "Event description is required").optional(),
    shortDesc: z
      .string()
      .max(300, "Short description cannot exceed 300 characters")
      .optional(),
    eventType: z.string().min(1, "Event type is required").optional(),
    category: z.string().min(1, "Event category is required").optional(),
    categoryId: z.string().optional(),
    eventCategories: z
      .array(z.string())
      .min(1, "At least one event category is required")
      .optional(),
    eventLanguage: z.string().optional(),
    startDate: z
      .string()
      .refine((date) => !isNaN(Date.parse(date)), {
        message: "Invalid start date format",
      })
      .optional(),
    endDate: z
      .string()
      .refine((date) => !isNaN(Date.parse(date)), {
        message: "Invalid end date format",
      })
      .optional(),
    startTime: z.string().min(1, "Start time is required").optional(),
    endTime: z.string().min(1, "End time is required").optional(),
    location: locationSchema.optional(),
    ticketPrice: z
      .number()
      .min(0, "Ticket price cannot be negative")
      .optional(),
    totalSeats: z.number().min(1, "Total seats must be at least 1").optional(),
    availableSeats: z
      .number()
      .min(0, "Available seats cannot be negative")
      .optional(),
    seatTypes: z.array(seatTypeSchema).optional(),
    eventPasses: z.array(eventPassSchema).optional(),
    maxTicketsPerPerson: z.number().min(1).optional(),
    posterImage: z.string().min(1, "Poster image is required").optional(),
    verticalPoster: z.string().optional(),
    videoUrl: z.string().optional(),
    cloudflareVideoUid: z.string().optional(),
    galleryImages: z.array(z.string()).optional(),
    performers: z.array(performerSchema).optional(),
    organizers: z.array(organizerSchema).optional(),
    tags: z.array(z.string()).optional(),
    status: z
      .enum(["upcoming", "ongoing", "completed", "cancelled"])
      .optional(),
    isActive: z.boolean().optional(),
    isGovernmentEvent: z.boolean().optional(),
    // Home page placement
    homeSection: optionalObjectId,
    homeSectionTitle: optionalObjectId,
    sectionType: sectionTypeEnum.optional(),
    order: z.number().int().min(0, "Order cannot be negative").optional(),
    homeBanner: z.boolean().optional(),
    // Visibility schedule
    isScheduled: z.boolean().optional(),
    visibleFrom: z.string().nullable().optional(),
    visibleUntil: z.string().nullable().optional(),
    autoDeleteOnExpiry: z.boolean().optional(),
  }),
});

// Get events query validation
const getEventsValidation = z.object({
  query: z.object({
    page: z.string().optional(),
    limit: z.string().optional(),
    search: z.string().optional(),
    eventType: z.string().optional(),
    category: z.string().optional(),
    categoryId: z.string().optional(),
    eventLanguage: z.string().optional(),
    city: z.string().optional(),
    status: z
      .enum(["upcoming", "ongoing", "completed", "cancelled"])
      .optional(),
    startDate: z.string().optional(),
    endDate: z.string().optional(),
    minPrice: z.string().optional(),
    maxPrice: z.string().optional(),
    // Home page filters
    homeSection: z.string().optional(),
    homeSectionTitle: z.string().optional(),
    sectionType: sectionTypeEnum.optional(),
    homeBanner: z.enum(["true", "false"]).optional(),
    vendorOnly: z.enum(["true", "false"]).optional(),
    sortBy: z
      .enum([
        "title",
        "startDate",
        "ticketPrice",
        "createdAt",
        "totalTicketsSold",
        "order",
      ])
      .optional(),
    sortOrder: z.enum(["asc", "desc"]).optional(),
  }),
});

export const EventValidation = {
  createEventValidation,
  updateEventValidation,
  getEventsValidation,
};
