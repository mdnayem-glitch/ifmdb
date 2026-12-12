import mongoose, { Document, Schema, Types } from "mongoose";

// Seat Type Schema for dynamic pricing
const SeatTypeSchema = new Schema({
  name: { type: String, required: true, trim: true },
  price: { type: Number, required: true, min: 0 },
  totalSeats: { type: Number, required: true, min: 0 },
  availableSeats: { type: Number, required: true, min: 0 },
});

// Event Pass Schema - grants access to ALL days of a multi-day event.
const EventPassSchema = new Schema({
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
const EventPerformerSchema = new Schema({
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
const EventOrganizerSchema = new Schema({
  name: { type: String, required: true },
  email: { type: String, default: "" },
  phone: { type: String, default: "" },
  logo: { type: String, default: "" },
});

// Location Schema
const LocationSchema = new Schema({
  venueName: { type: String, required: true },
  address: { type: String, required: true },
  city: { type: String, required: true },
  state: { type: String, default: "" },
  postalCode: { type: String, default: "" },
  latitude: { type: Number, default: 0 },
  longitude: { type: Number, default: 0 },
});

// Seat Type Interface
export interface ISeatType {
  name: string;
  price: number;
  totalSeats: number;
  availableSeats: number;
}

// Event Pass Interface - grants access to all days of a multi-day event
export interface IEventPass {
  name: string;
  price: number;
  totalPasses: number;
  availablePasses: number;
  maxPassesPerPerson: number;
  foodIncluded?: boolean;
  parkingAvailable?: boolean;
  description?: string;
}

// Default Event Categories (Participation Types)
export const DEFAULT_EVENT_CATEGORIES = [
  "Awardee & Represent our show",
  "Sponsored",
  "Ticket Booking",
  "Participate",
];

// How the movie card is shown inside its home page section
export const SECTION_TYPES = ["vertical", "horizontal"] as const;
export type SectionType = (typeof SECTION_TYPES)[number];

// Event Interface
export interface IEvent extends Document {
  title: string;
  description: string;
  shortDesc: string;
  eventType: string;
  category: string;
  categoryId?: mongoose.Types.ObjectId;
  eventCategories: string[];
  eventLanguage: string;
  startDate: Date;
  endDate?: Date;
  startTime: string;
  endTime: string;
  location: typeof LocationSchema;
  ticketPrice: number;
  totalSeats: number;
  availableSeats: number;
  seatTypes: ISeatType[];
  eventPasses: IEventPass[];
  maxTicketsPerPerson: number;
  posterImage: string;
  verticalPoster?: string;
  videoUrl?: string;
  cloudflareVideoUid?: string;
  galleryImages: string[];
  performers: (typeof EventPerformerSchema)[];
  organizers: (typeof EventOrganizerSchema)[];
  tags: string[];
  totalTicketsSold: number;
  status: "upcoming" | "ongoing" | "completed" | "cancelled";
  isActive: boolean;
  vendorId?: mongoose.Types.ObjectId | null;
  homeSection?: Types.ObjectId | null; // -> SectionDivider
  homeSectionTitle?: Types.ObjectId | null; // -> SectionTitle
  // Home page placement
  sectionType?: SectionType; // vertical | horizontal card in the section
  order?: number; // position inside the section (lower comes first)
  homeBanner?: boolean; // show this event in the home page banner
  // Visibility Schedule - for time-limited events
  isScheduled: boolean;
  visibleFrom: Date | null;
  visibleUntil: Date | null;
  autoDeleteOnExpiry: boolean;
  isGovernmentEvent: boolean; // Government events have fixed 10% platform fee
  createdAt: Date;
  updatedAt: Date;
}

const eventSchema: Schema = new Schema(
  {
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
      type: mongoose.Schema.Types.ObjectId,
      ref: "EventCategory",
    },
    eventCategories: {
      type: [String],
      default: DEFAULT_EVENT_CATEGORIES,
      validate: {
        validator: function (v: string[]) {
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
      type: mongoose.Schema.Types.ObjectId,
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
      type: mongoose.Schema.Types.ObjectId,
      ref: "SectionDivider",
      default: null,
    },
    // Home page section title (dropdown -> SectionTitle)
    homeSectionTitle: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "SectionTitle",
      default: null,
    },
    // Card layout inside the section (dropdown)
    sectionType: {
      type: String,
      enum: SECTION_TYPES,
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
  },
  {
    timestamps: true,
  },
);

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

const Event = mongoose.model<IEvent>("Event", eventSchema);

export default Event;
