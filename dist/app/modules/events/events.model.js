"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.SECTION_TYPES = exports.DEFAULT_EVENT_CATEGORIES = void 0;
const mongoose_1 = __importStar(require("mongoose"));
// Seat Type Schema for dynamic pricing
const SeatTypeSchema = new mongoose_1.Schema({
    name: { type: String, required: true, trim: true },
    price: { type: Number, required: true, min: 0 },
    totalSeats: { type: Number, required: true, min: 0 },
    availableSeats: { type: Number, required: true, min: 0 },
});
// Event Pass Schema - grants access to ALL days of a multi-day event.
const EventPassSchema = new mongoose_1.Schema({
    name: { type: String, required: true, trim: true },
    price: { type: Number, required: true, min: 0 },
    totalPasses: { type: Number, required: true, min: 0 },
    availablePasses: { type: Number, required: true, min: 0 },
    // Max passes a single user can buy
    maxPassesPerPerson: { type: Number, default: 5, min: 1 },
    // Pass perks
    foodIncluded: { type: Boolean, default: false },
    parkingAvailable: { type: Boolean, default: false },
    description: { type: String, default: "" },
});
// Event Performer Schema
const EventPerformerSchema = new mongoose_1.Schema({
    name: { type: String, required: true },
    type: {
        type: String,
        enum: ["artist", "comedian", "band", "speaker", "other"],
        default: "artist",
    },
    image: { type: String, default: "" },
    bio: { type: String, default: "" },
});
// Event Organizer Schema
const EventOrganizerSchema = new mongoose_1.Schema({
    name: { type: String, required: true },
    email: { type: String, default: "" },
    phone: { type: String, default: "" },
    logo: { type: String, default: "" },
});
// Location Schema
const LocationSchema = new mongoose_1.Schema({
    venueName: { type: String, required: true },
    address: { type: String, required: true },
    city: { type: String, required: true },
    state: { type: String, default: "" },
    postalCode: { type: String, default: "" },
    latitude: { type: Number, default: 0 },
    longitude: { type: Number, default: 0 },
});
// Default Event Categories (Participation Types)
exports.DEFAULT_EVENT_CATEGORIES = [
    "Awardee & Represent our show",
    "Sponsored",
    "Ticket Booking",
    "Participate",
];
// How the movie card is shown inside its home page section
exports.SECTION_TYPES = ["vertical", "horizontal"];
const eventSchema = new mongoose_1.Schema({
    title: {
        type: String,
        required: [true, "Event title is required"],
        trim: true,
    },
    description: {
        type: String,
        required: [true, "Event description is required"],
    },
    shortDesc: {
        type: String,
        trim: true,
        default: "",
        maxlength: [300, "Short description cannot exceed 300 characters"],
    },
    eventType: {
        // Event types are admin-managed via the EventType CRUD.
        type: String,
        trim: true,
        required: [true, "Event type is required"],
    },
    category: {
        type: String,
        required: [true, "Event category is required"],
    },
    categoryId: {
        type: mongoose_1.default.Schema.Types.ObjectId,
        ref: "EventCategory",
    },
    eventCategories: {
        type: [String],
        default: exports.DEFAULT_EVENT_CATEGORIES,
        validate: {
            validator: function (v) {
                return v && v.length > 0;
            },
            message: "At least one event category is required",
        },
    },
    eventLanguage: {
        type: String,
        default: "English",
    },
    startDate: {
        type: Date,
        required: [true, "Start date is required"],
    },
    endDate: {
        type: Date,
    },
    startTime: {
        type: String,
        required: [true, "Start time is required"],
    },
    endTime: {
        type: String,
        required: [true, "End time is required"],
    },
    location: {
        type: LocationSchema,
        required: [true, "Location is required"],
    },
    ticketPrice: {
        type: Number,
        required: [true, "Ticket price is required"],
        min: [0, "Ticket price cannot be negative"],
    },
    totalSeats: {
        type: Number,
        required: [true, "Total seats is required"],
        min: [1, "Total seats must be at least 1"],
    },
    availableSeats: {
        type: Number,
        required: [true, "Available seats is required"],
        min: [0, "Available seats cannot be negative"],
    },
    seatTypes: {
        type: [SeatTypeSchema],
        default: [],
    },
    eventPasses: {
        type: [EventPassSchema],
        default: [],
    },
    maxTicketsPerPerson: {
        type: Number,
        default: 10,
        min: [1, "Max tickets per person must be at least 1"],
    },
    totalTicketsSold: {
        type: Number,
        default: 0,
    },
    posterImage: {
        type: String,
        required: [true, "Poster image is required"],
    },
    verticalPoster: {
        type: String,
        default: "",
    },
    videoUrl: {
        type: String,
        default: "",
    },
    cloudflareVideoUid: {
        type: String,
        default: "",
    },
    galleryImages: [{ type: String }],
    performers: [EventPerformerSchema],
    organizers: [EventOrganizerSchema],
    tags: [{ type: String, trim: true }],
    status: {
        type: String,
        enum: ["upcoming", "ongoing", "completed", "cancelled"],
        default: "upcoming",
    },
    isActive: {
        type: Boolean,
        default: true,
    },
    // Vendor ownership
    vendorId: {
        type: mongoose_1.default.Schema.Types.ObjectId,
        ref: "User",
        default: null,
    },
    // Government Event - fixed 10% platform fee
    isGovernmentEvent: {
        type: Boolean,
        default: false,
    },
    // ============ HOME PAGE PLACEMENT ============
    // Home page section (dropdown -> SectionDivider)
    homeSection: {
        type: mongoose_1.default.Schema.Types.ObjectId,
        ref: "SectionDivider",
        default: null,
    },
    // Home page section title (dropdown -> SectionTitle)
    homeSectionTitle: {
        type: mongoose_1.default.Schema.Types.ObjectId,
        ref: "SectionTitle",
        default: null,
    },
    // Card layout inside the section (dropdown)
    sectionType: {
        type: String,
        enum: exports.SECTION_TYPES,
        default: "vertical",
    },
    // Position inside the section (lower comes first)
    order: {
        type: Number,
        default: 0,
        min: [0, "Order cannot be negative"],
    },
    // Show in home page banner (toggle)
    homeBanner: {
        type: Boolean,
        default: false,
    },
    // Visibility Schedule - for time-limited events
    isScheduled: {
        type: Boolean,
        default: false,
    },
    visibleFrom: {
        type: Date,
        default: null,
    },
    visibleUntil: {
        type: Date,
        default: null,
    },
    autoDeleteOnExpiry: {
        type: Boolean,
        default: false,
    },
}, {
    timestamps: true,
});
// Indexes for better query performance
eventSchema.index({ title: "text", description: "text" });
eventSchema.index({ eventType: 1 });
eventSchema.index({ category: 1 });
eventSchema.index({ categoryId: 1 });
eventSchema.index({ eventLanguage: 1 });
eventSchema.index({ startDate: 1 });
eventSchema.index({ "location.city": 1 });
eventSchema.index({ status: 1 });
eventSchema.index({ isActive: 1 });
eventSchema.index({ totalTicketsSold: -1 });
eventSchema.index({ vendorId: 1 });
eventSchema.index({ homeSection: 1, homeSectionTitle: 1, order: 1 });
eventSchema.index({ homeBanner: 1, order: 1 });
// Compound indexes matching hot public/vendor list + sort + scheduler queries
eventSchema.index({ isActive: 1, startDate: 1 });
eventSchema.index({ isActive: 1, status: 1, startDate: 1 });
eventSchema.index({ isActive: 1, homeSection: 1, homeSectionTitle: 1, order: 1, startDate: 1 });
eventSchema.index({ isActive: 1, homeBanner: 1, order: 1, startDate: 1 });
eventSchema.index({ vendorId: 1, startDate: 1 });
eventSchema.index({ isScheduled: 1, isActive: 1, visibleUntil: 1 });
const Event = mongoose_1.default.model("Event", eventSchema);
exports.default = Event;
