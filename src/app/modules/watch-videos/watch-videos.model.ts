import mongoose, { Document, Schema } from "mongoose";
import { Types } from "mongoose";

// ===================== Reference helpers =====================

// A populated object becomes its _id; "" / undefined become null
const cleanId = (v: any) => {
  if (v === "" || v === undefined || v === null) return null;
  if (typeof v === "object" && v._id) return v._id;
  return v;
};

// Always an array of ids with blanks removed
const cleanIdList = (v: any) => {
  const list = Array.isArray(v) ? v : v === "" || v == null ? [] : [v];
  return list
    .map((x: any) => (x && typeof x === "object" && x._id ? x._id : x))
    .filter((x: any) => x !== "" && x !== null && x !== undefined);
};

// Subtitle/Caption Schema - for multi-language subtitles
const SubtitleSchema = new Schema({
  language: { type: String, required: true, trim: true },
  languageCode: { type: String, required: true, trim: true, lowercase: true },
  label: { type: String, required: true, trim: true },
  url: { type: String, required: true },
  isDefault: { type: Boolean, default: false },
  isActive: { type: Boolean, default: true },
});

// Audio Track Schema - for multi-language audio
const AudioTrackSchema = new Schema({
  language: { type: String, required: true, trim: true },
  languageCode: { type: String, required: true, trim: true, lowercase: true },
  label: { type: String, required: true, trim: true },
  url: { type: String, required: true },
  isDefault: { type: Boolean, default: false },
  isActive: { type: Boolean, default: true },
});

// Country Pricing Schema - for country-wise pricing
const CountryPricingSchema = new Schema({
  countryCode: { type: String, required: true, uppercase: true, trim: true },
  countryName: { type: String, required: true, trim: true },
  currency: { type: String, required: true, uppercase: true, default: "INR" },
  price: { type: Number, required: true, min: 0 },
  isActive: { type: Boolean, default: true },
});

// Episode Schema - for series/episodic content
const EpisodeSchema = new Schema(
  {
    episodeNumber: { type: Number, required: true, min: 1 },
    title: { type: String, required: true, trim: true },
    description: { type: String, default: "" },
    videoUrl: { type: String, required: true },
    thumbnailUrl: { type: String, default: "" },
    duration: { type: Number, required: true, min: 0 }, // in seconds
    releaseDate: { type: Date, default: Date.now },
    isActive: { type: Boolean, default: true },
    viewCount: { type: Number, default: 0 },
    // Visibility Schedule - for time-limited episodes
    isScheduled: { type: Boolean, default: false },
    visibleFrom: { type: Date, default: null },
    visibleUntil: { type: Date, default: null },
    autoDeleteOnExpiry: { type: Boolean, default: false },
  },
  { timestamps: true },
);

// Season Schema - for organizing episodes
const SeasonSchema = new Schema(
  {
    seasonNumber: { type: Number, required: true, min: 1 },
    title: { type: String, default: "" },
    description: { type: String, default: "" },
    episodes: [EpisodeSchema],
    releaseDate: { type: Date, default: Date.now },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true },
);

// Channel Interface
export interface IChannel extends Document {
  name: string;
  description: string;
  logoUrl: string;
  bannerUrl: string;
  ownerId: mongoose.Types.ObjectId;
  ownerType: "admin" | "vendor";
  subscriberCount: number;
  totalViews: number;
  isVerified: boolean;
  isActive: boolean;
  socialLinks: {
    website?: string;
    youtube?: string;
    instagram?: string;
    twitter?: string;
    facebook?: string;
  };
  createdAt: Date;
  updatedAt: Date;
}

// Channel Schema
const channelSchema: Schema = new Schema(
  {
    name: {
      type: String,
      required: [true, "Channel name is required"],
      trim: true,
      unique: true,
    },
    description: { type: String, default: "" },
    logoUrl: { type: String, default: "" },
    bannerUrl: { type: String, default: "" },
    ownerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    ownerType: {
      type: String,
      enum: ["admin", "vendor"],
      required: true,
    },
    subscriberCount: { type: Number, default: 0 },
    totalViews: { type: Number, default: 0 },
    isVerified: { type: Boolean, default: false },
    isActive: { type: Boolean, default: true },
    socialLinks: {
      website: { type: String, default: "" },
      youtube: { type: String, default: "" },
      instagram: { type: String, default: "" },
      twitter: { type: String, default: "" },
      facebook: { type: String, default: "" },
    },
  },
  { timestamps: true },
);

// Channel Subscription Schema
const channelSubscriptionSchema: Schema = new Schema(
  {
    channelId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Channel",
      required: true,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    isNotificationEnabled: { type: Boolean, default: true },
  },
  { timestamps: true },
);

export type SectionType = "vertical" | "horizontal";

// Watch Video Interface
export interface IWatchVideo extends Document {
  title: string;
  description: string;
  shortDesc: string;
  channelId: mongoose.Types.ObjectId;
  videoType: "single" | "series";
  category: string;
  categoryId?: mongoose.Types.ObjectId;
  // Home page / listing references (dropdowns)
  homeSection?: Types.ObjectId | null; // -> SectionDivider
  homeSectionTitle?: Types.ObjectId | null; // -> SectionTitle
  PopularGenres: Types.ObjectId[]; // -> PopularGeners (multi-select)
  PopularLanguages: Types.ObjectId[]; // -> PopularLanguage (multi-select)
  sectionType?: SectionType; // vertical | horizontal card in the section
  order?: number; // position inside the section (lower comes first)
  homeBanner?: boolean;

  genres: string[];
  languages: string[];
  tags: string[];

  // For single video
  videoUrl?: string;
  trailerUrl?: string;
  cloudflareVideoUid?: string;
  cloudflareTrailerUid?: string;

  // For series
  seasons?: (typeof SeasonSchema)[];
  totalEpisodes?: number;

  // Media
  thumbnailUrl: string;
  posterUrl: string;
  backdropUrl?: string;
  galleryImages?: string[];

  // Duration & Release
  duration: number; // For single video (in seconds), for series it's total duration
  releaseDate: Date;

  // Pricing
  isFree: boolean;
  defaultPrice: number;
  countryPricing: (typeof CountryPricingSchema)[];

  // Ratings & Stats
  averageRating: number;
  totalRatings: number;
  viewCount: number;
  likeCount: number;

  // Certification & Age rating
  ageRating: string;
  certification?: string;

  // Cast & Crew (simple)
  director?: string;
  producer?: string;
  cast: Array<{ name: string; role?: string; image?: string }>;
  crew: Array<{ name: string; designation?: string; image?: string }>;

  // Status
  status: "draft" | "published" | "archived";
  isActive: boolean;
  isFeatured: boolean;

  // Vendor/Admin ownership
  uploadedBy: mongoose.Types.ObjectId;
  uploadedByType: "admin" | "vendor";

  createdAt: Date;
  updatedAt: Date;
}

// Watch Video Schema
const watchVideoSchema: Schema = new Schema(
  {
    title: {
      type: String,
      required: [true, "Video title is required"],
      trim: true,
    },
    description: {
      type: String,
      required: [true, "Video description is required"],
    },
    channelId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Channel",
      required: [true, "Channel is required"],
    },
    videoType: {
      type: String,
      enum: ["single", "series"],
      required: [true, "Video type is required"],
    },
    category: {
      type: String,
      required: [true, "Category is required"],
    },
    categoryId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "WatchVideoCategory",
    },
    genres: [{ type: String, trim: true }],
    languages: [{ type: String, trim: true }],
    tags: [{ type: String, trim: true }],

    // For single video
    videoUrl: { type: String, default: "" },
    trailerUrl: { type: String, default: "" },
    cloudflareVideoUid: { type: String, default: "" },
    cloudflareTrailerUid: { type: String, default: "" },

    // Multi-language support
    subtitles: [SubtitleSchema],
    audioTracks: [AudioTrackSchema],
    defaultSubtitleLanguage: { type: String, default: "" },
    defaultAudioLanguage: { type: String, default: "en" },

    // For series
    seasons: [SeasonSchema],
    totalEpisodes: { type: Number, default: 0 },

    // Media
    thumbnailUrl: {
      type: String,
      required: [true, "Thumbnail is required"],
    },
    posterUrl: {
      type: String,
      required: [true, "Poster is required"],
    },
    backdropUrl: { type: String, default: "" },
    galleryImages: [{ type: String }],

    // Duration & Release
    duration: {
      type: Number,
      required: [true, "Duration is required"],
      min: 0,
    },
    releaseDate: {
      type: Date,
      required: [true, "Release date is required"],
    },

    // Pricing
    isFree: { type: Boolean, default: false },
    defaultPrice: { type: Number, default: 0, min: 0 },
    countryPricing: [CountryPricingSchema],

    // Ratings & Stats
    averageRating: { type: Number, default: 0, min: 0, max: 10 },
    totalRatings: { type: Number, default: 0 },
    viewCount: { type: Number, default: 0 },
    likeCount: { type: Number, default: 0 },

    // Certification & Age rating
    ageRating: {
      type: String,
      enum: ["U", "UA", "A", "S", "G", "PG", "PG-13", "R", "NC-17"],
      default: "U",
    },
    certification: { type: String, default: "" },

    // Cast & Crew
    director: { type: String, default: "" },
    producer: { type: String, default: "" },
    cast: [
      {
        name: { type: String, required: true },
        role: { type: String, default: "" },
        image: { type: String, default: "" },
      },
    ],
    crew: [
      {
        name: { type: String, required: true },
        designation: { type: String, default: "" },
        image: { type: String, default: "" },
      },
    ],

    // Status
    status: {
      type: String,
      enum: ["draft", "published", "archived"],
      default: "draft",
    },
    isActive: { type: Boolean, default: true },
    isFeatured: { type: Boolean, default: false },

    // Vendor/Admin ownership
    uploadedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    uploadedByType: {
      type: String,
      enum: ["admin", "vendor"],
      required: true,
    },

    // ==================== Home page / listing references ====================
    homeSection: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "SectionDivider",
      default: null,
      set: cleanId,
    },
    homeSectionTitle: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "SectionTitle",
      default: null,
      set: cleanId,
    },
    PopularGenres: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: "PopularGeners" }],
      default: [],
      set: cleanIdList,
    },
    PopularLanguages: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: "PopularLanguage" }], // singular, same as movies
      default: [],
      set: cleanIdList,
    },
    // vertical | horizontal card in the section
    sectionType: {
      type: String,
      enum: ["vertical", "horizontal"],
      default: "vertical",
    },
    // position inside the section (lower comes first)
    order: { type: Number, min: 0, default: 0 },
    homeBanner: { type: Boolean, default: false },

    // Visibility Schedule - for time-limited videos
    isScheduled: { type: Boolean, default: false },
    visibleFrom: { type: Date, default: null },
    visibleUntil: { type: Date, default: null },
    autoDeleteOnExpiry: { type: Boolean, default: false },
  },
  { timestamps: true },
);

// Video Purchase Schema - tracks user purchases
const videoPurchaseSchema: Schema = new Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    videoId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "WatchVideo",
      required: true,
    },
    purchaseType: {
      type: String,
      enum: ["rent", "buy"],
      default: "buy",
    },
    amount: { type: Number, required: true, min: 0 },
    currency: { type: String, required: true, default: "INR" },
    countryCode: { type: String, required: true },
    paymentStatus: {
      type: String,
      enum: ["pending", "completed", "failed", "refunded"],
      default: "pending",
    },
    paymentMethod: { type: String, default: "cashfree" },
    transactionId: { type: String, required: true },
    purchaseReference: { type: String, required: true, unique: true },
    expiresAt: { type: Date, default: null }, // For rental purchases
    customerDetails: {
      name: { type: String, required: true },
      email: { type: String, required: true },
      phone: { type: String, required: false, default: "" },
    },
    purchasedAt: { type: Date, default: Date.now },
  },
  { timestamps: true },
);

// Video Payment Transaction Schema
const videoPaymentTransactionSchema: Schema = new Schema(
  {
    purchaseId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "VideoPurchase",
      required: true,
    },
    paymentGateway: {
      type: String,
      enum: ["cashfree", "razorpay", "stripe"],
      default: "cashfree",
    },
    gatewayTransactionId: { type: String, required: true },
    amount: { type: Number, required: true },
    currency: { type: String, default: "INR" },
    status: {
      type: String,
      enum: ["pending", "success", "failed", "refunded"],
      default: "pending",
    },
    paymentMethod: { type: String, default: "" },
    gatewayResponse: { type: Schema.Types.Mixed },
    processedAt: { type: Date },
  },
  { timestamps: true },
);

// Video Rating/Review Schema
const videoReviewSchema: Schema = new Schema(
  {
    videoId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "WatchVideo",
      required: true,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    rating: { type: Number, required: true, min: 1, max: 10 },
    reviewText: { type: String, default: "" },
    isVerified: { type: Boolean, default: false },
    helpfulCount: { type: Number, default: 0 },
  },
  { timestamps: true },
);

// Video Watch History Schema
const videoWatchHistorySchema: Schema = new Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    videoId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "WatchVideo",
      required: true,
    },
    episodeId: { type: String, default: null }, // For series
    seasonNumber: { type: Number, default: null },
    episodeNumber: { type: Number, default: null },
    watchedDuration: { type: Number, default: 0 }, // in seconds
    totalDuration: { type: Number, required: true }, // in seconds
    progress: { type: Number, default: 0 }, // percentage 0-100
    isCompleted: { type: Boolean, default: false },
    lastWatchedAt: { type: Date, default: Date.now },
  },
  { timestamps: true },
);

// Watch Video Category Schema
const watchVideoCategorySchema: Schema = new Schema(
  {
    name: {
      type: String,
      required: [true, "Category name is required"],
      trim: true,
      unique: true,
    },
    description: { type: String, default: "" },
    imageUrl: { type: String, default: "" },
    iconUrl: { type: String, default: "" },
    parentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "WatchVideoCategory",
      default: null,
    },
    order: { type: Number, default: 0 },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true },
);

// Video Like Schema
const videoLikeSchema: Schema = new Schema(
  {
    videoId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "WatchVideo",
      required: true,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
  },
  { timestamps: true },
);

// Indexes for better query performance
watchVideoSchema.index({ title: "text", description: "text", tags: "text" });
watchVideoSchema.index({ channelId: 1 });
watchVideoSchema.index({ category: 1 });
watchVideoSchema.index({ categoryId: 1 });
watchVideoSchema.index({ genres: 1 });
watchVideoSchema.index({ languages: 1 });
watchVideoSchema.index({ releaseDate: -1 });
watchVideoSchema.index({ status: 1 });
watchVideoSchema.index({ isActive: 1 });
watchVideoSchema.index({ isFeatured: 1 });
watchVideoSchema.index({ viewCount: -1 });
watchVideoSchema.index({ averageRating: -1 });
watchVideoSchema.index({ uploadedBy: 1 });
watchVideoSchema.index({ homeSection: 1, order: 1 });
watchVideoSchema.index({ homeSectionTitle: 1 });
watchVideoSchema.index({ PopularGenres: 1 });
watchVideoSchema.index({ PopularLanguages: 1 });
watchVideoSchema.index({ homeBanner: 1 });
watchVideoSchema.index({ isScheduled: 1, visibleFrom: 1, visibleUntil: 1 });
// Compound indexes matching hot public/channel/featured/trending queries
watchVideoSchema.index({ isActive: 1, createdAt: -1 });
watchVideoSchema.index({ isActive: 1, status: 1, isFeatured: 1, viewCount: -1 });
watchVideoSchema.index({ isActive: 1, status: 1, updatedAt: -1, viewCount: -1 });
watchVideoSchema.index({ isActive: 1, homeSection: 1, order: 1 });
watchVideoSchema.index({ isActive: 1, homeBanner: 1, order: 1 });
watchVideoSchema.index({ channelId: 1, isActive: 1, status: 1, createdAt: -1 });

channelSchema.index({ name: "text", description: "text" });
channelSchema.index({ ownerId: 1 });
channelSchema.index({ isActive: 1 });
channelSchema.index({ subscriberCount: -1 });

channelSubscriptionSchema.index({ channelId: 1, userId: 1 }, { unique: true });
channelSubscriptionSchema.index({ userId: 1 });
videoPurchaseSchema.index({ userId: 1, videoId: 1 });
videoPurchaseSchema.index({ userId: 1, paymentStatus: 1, purchasedAt: -1 });
videoPurchaseSchema.index({ videoId: 1, paymentStatus: 1, purchasedAt: -1 });
videoPurchaseSchema.index({ paymentStatus: 1, purchasedAt: -1 });
videoPurchaseSchema.index({ transactionId: 1 });
videoReviewSchema.index({ videoId: 1, userId: 1 }, { unique: true });
videoReviewSchema.index({ videoId: 1, createdAt: -1 });
videoWatchHistorySchema.index({ userId: 1, videoId: 1 });
videoWatchHistorySchema.index({ userId: 1, lastWatchedAt: -1 });
videoWatchHistorySchema.index({ userId: 1, isCompleted: 1, lastWatchedAt: -1 });
videoLikeSchema.index({ videoId: 1, userId: 1 }, { unique: true });

// Export models
export const Channel = mongoose.model<IChannel>("Channel", channelSchema);
export const ChannelSubscription = mongoose.model(
  "ChannelSubscription",
  channelSubscriptionSchema,
);
export const WatchVideo = mongoose.model<IWatchVideo>(
  "WatchVideo",
  watchVideoSchema,
);
export const VideoPurchase = mongoose.model(
  "VideoPurchase",
  videoPurchaseSchema,
);
export const VideoPaymentTransaction = mongoose.model(
  "VideoPaymentTransaction",
  videoPaymentTransactionSchema,
);
export const VideoReview = mongoose.model("VideoReview", videoReviewSchema);
export const VideoWatchHistory = mongoose.model(
  "VideoWatchHistory",
  videoWatchHistorySchema,
);
export const WatchVideoCategory = mongoose.model(
  "WatchVideoCategory",
  watchVideoCategorySchema,
);
export const VideoLike = mongoose.model("VideoLike", videoLikeSchema);
