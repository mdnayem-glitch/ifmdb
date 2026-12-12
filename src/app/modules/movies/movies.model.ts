import mongoose, { Document, Schema, Types } from "mongoose";

// ===================== Sub schemas =====================

// Cast and Crew Schema
const CastCrewSchema = new Schema({
  name: { type: String, required: true },
  role: {
    type: String,
    enum: [
      "actor",
      "actress",
      "director",
      "producer",
      "writer",
      "cinematographer",
      "music_director",
      "editor",
      "other",
    ],
    required: true,
  },
  characterName: { type: String, default: "" }, // For actors/actresses
  profileImage: { type: String, default: "" },
  bio: { type: String, default: "" },
  isMainCast: { type: Boolean, default: false },
});

// Admin Panel specific simple schemas
const CastSchema = new Schema({
  name: { type: String, required: true },
  type: { type: String, default: "" },
  image: { type: String, default: "" },
});

const CrewSchema = new Schema({
  name: { type: String, required: true },
  designation: { type: String, default: "" },
  image: { type: String, default: "" },
});

const CompanySchema = new Schema(
  {
    productionHouse: { type: String, default: "" },
    website: { type: String, default: "" },
    address: { type: String, default: "" },
    state: { type: String, default: "" },
    phone: { type: String, default: "" },
    email: { type: String, default: "" },
  },
  { _id: false },
);

// Country-wise Asking Price Schema
const CountryPricingSchema = new Schema(
  {
    countryCode: { type: String, required: true },
    countryName: { type: String, required: true },
    currency: { type: String, required: true },
    askingPrice: { type: Number, min: 0, default: 0 },
    negotiable: { type: Boolean, default: true },
    notes: { type: String, default: "" },
  },
  { _id: false },
);

// Review Schema
const ReviewSchema = new Schema({
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    required: true,
  },
  userName: { type: String, required: true },
  userImage: { type: String, default: "" },
  rating: { type: Number, min: 1, max: 10, required: true },
  reviewText: { type: String, required: true },
  isVerified: { type: Boolean, default: false },
  helpfulCount: { type: Number, default: 0 },
  createdAt: { type: Date, default: Date.now },
});

// ===================== Interfaces =====================

export interface ICastCrew {
  name: string;
  role:
    | "actor"
    | "actress"
    | "director"
    | "producer"
    | "writer"
    | "cinematographer"
    | "music_director"
    | "editor"
    | "other";
  characterName?: string;
  profileImage?: string;
  bio?: string;
  isMainCast?: boolean;
}

export interface IReview {
  userId: Types.ObjectId;
  userName: string;
  userImage?: string;
  rating: number;
  reviewText: string;
  isVerified?: boolean;
  helpfulCount?: number;
  createdAt?: Date;
}

export type TradeStatus =
  | "get_it_now"
  | "sold_out"
  | "out_of_stock"
  | "coming_soon"
  | "limited_offer"
  | "negotiating";

// How the movie card is shown inside its home page section
export type SectionType = "vertical" | "horizontal";

// Movie Interface
export interface IMovie extends Document {
  title: string;
  originalTitle?: string;
  MovieNameImg?: string;
  shortDesc?: string;
  description: string;
  releaseDate: Date;
  duration: number; // in minutes
  // Home page / listing references (dropdowns)
  homeSection?: Types.ObjectId | null; // -> SectionDivider
  homeSectionTitle?: Types.ObjectId | null; // -> SectionTitle
  PopularGenres: Types.ObjectId[]; // -> PopularGeners (multi-select)
  PopularLanguages: Types.ObjectId[]; // -> PopularLanguage (multi-select)
  category?: Types.ObjectId | null; // -> MovieCategory
  // Home page placement
  sectionType?: SectionType; // vertical | horizontal card in the section
  order?: number; // position inside the section (lower comes first)
  homeBanner?: boolean; // show this movie in the home page banner
  genres: string[];
  languages: string[];
  originalLanguage?: string;
  rating: "G" | "PG" | "PG-13" | "R" | "NC-17" | "NR"; // content rating
  imdbRating: number;
  rottenTomatoesRating: number;
  posterUrl: string;
  backdropUrl?: string;
  trailerUrl?: string;
  cloudflareTrailerUid?: string;
  galleryImages: string[];
  budget: number;
  boxOffice: number;
  country: string;
  productionCompanies: string[];
  distributors: string[];
  castCrew: ICastCrew[];
  reviews: IReview[];
  averageRating: number;
  totalReviews: number;
  formats: string[]; // e.g. 2D, 3D, IMAX, 4DX, Dolby Atmos, etc.
  status: "upcoming" | "released" | "in_production";
  isActive: boolean;
  tags: string[];
  awards: string[];
  // Admin panel additional fields
  director?: string;
  producer?: string;
  productionCost?: number;
  uaCertification?: string;
  company?: {
    productionHouse?: string;
    website?: string;
    address?: string;
    state?: string;
    phone?: string;
    email?: string;
  };
  cast?: Array<{ name: string; type?: string; image?: string }>;
  crew?: Array<{ name: string; designation?: string; image?: string }>;
  countryPricing?: Array<{
    countryCode: string;
    countryName: string;
    currency: string;
    askingPrice: number;
    negotiable?: boolean;
    notes?: string;
  }>;
  // Vendor / trade
  vendorId?: Types.ObjectId | null;
  tradeStatus?: TradeStatus;
  // Visibility Schedule - for time-limited trade movies
  isScheduled: boolean;
  visibleFrom: Date | null;
  visibleUntil: Date | null;
  autoDeleteOnExpiry: boolean;
  createdAt: Date;
  updatedAt: Date;
}

// ===================== Reference helpers =====================

// A populated object becomes its _id; "" / undefined become null
const cleanId = (v: any) => {
  if (v === "" || v === undefined || v === null) return null;
  if (typeof v === "object" && v._id) return v._id;
  return v;
};

// Always an array of ids with blanks removed (accepts a single value too)
const cleanIdList = (v: any) => {
  const list = Array.isArray(v) ? v : v === "" || v == null ? [] : [v];
  return list
    .map((x: any) => (x && typeof x === "object" && x._id ? x._id : x))
    .filter((x: any) => x !== "" && x !== null && x !== undefined);
};

// Single optional reference (ref model names must match your registered models)
const optionalRef = (ref: string) => ({
  type: Schema.Types.ObjectId,
  ref,
  default: null,
  set: cleanId,
});

// Multi-select reference
const refList = (ref: string) => ({
  type: [{ type: Schema.Types.ObjectId, ref }],
  default: [],
  set: cleanIdList,
});

const movieSchema: Schema = new Schema(
  {
    title: {
      type: String,
      required: [true, "Movie title is required"],
      trim: true,
    },
    originalTitle: { type: String, trim: true, default: "" },
    MovieNameImg: { type: String, default: "" },
    shortDesc: { type: String, default: "" },
    description: {
      type: String,
      required: [true, "Movie description is required"],
    },
    releaseDate: {
      type: Date,
      required: [true, "Release date is required"],
    },
    duration: {
      type: Number,
      required: [true, "Duration is required"],
      min: [1, "Duration must be at least 1 minute"],
    },

    // ---------- Dropdown references ----------
    homeSection: optionalRef("SectionDivider"),
    homeSectionTitle: optionalRef("SectionTitle"),
    PopularGenres: refList("PopularGeners"),
    PopularLanguages: refList("PopularLanguage"),
    category: optionalRef("MovieCategory"),

    // ---------- Home page placement ----------
    sectionType: {
      type: String,
      enum: ["vertical", "horizontal"],
      default: "vertical",
    },
    order: { type: Number, min: 0, default: 0 },
    homeBanner: { type: Boolean, default: false },

    genres: [{ type: String }],
    languages: [{ type: String }],
    originalLanguage: { type: String, default: "" },
    rating: {
      type: String,
      enum: ["G", "PG", "PG-13", "R", "NC-17", "NR"],
      default: "NR",
    },
    imdbRating: { type: Number, min: 0, max: 10, default: 0 },
    rottenTomatoesRating: { type: Number, min: 0, max: 100, default: 0 },
    posterUrl: {
      type: String,
      required: [true, "Poster URL is required"],
    },
    backdropUrl: { type: String, default: "" },
    trailerUrl: { type: String, default: "" },
    cloudflareTrailerUid: { type: String, default: "" },
    galleryImages: [{ type: String }],
    budget: { type: Number, min: 0, default: 0 },
    boxOffice: { type: Number, min: 0, default: 0 },
    country: {
      type: String,
      required: [true, "Country is required"],
    },
    productionCompanies: [{ type: String }],
    distributors: [{ type: String }],
    castCrew: [CastCrewSchema],
    reviews: [ReviewSchema],
    averageRating: { type: Number, min: 0, max: 10, default: 0 },
    totalReviews: { type: Number, default: 0 },
    formats: [{ type: String }],
    status: {
      type: String,
      enum: ["upcoming", "released", "in_production"],
      default: "upcoming",
    },
    isActive: { type: Boolean, default: true },
    tags: [{ type: String, trim: true }],
    awards: [{ type: String }],

    // Admin panel specific fields
    director: { type: String, default: "" },
    producer: { type: String, default: "" },
    productionCost: { type: Number, min: 0, default: 0 },
    uaCertification: { type: String, default: "" },
    company: { type: CompanySchema, default: undefined },
    cast: [CastSchema],
    crew: [CrewSchema],

    // Country-wise asking prices for film rights
    countryPricing: [CountryPricingSchema],

    // Vendor ownership
    vendorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
      set: cleanId,
    },

    // Trade status for film mart cards (Get It Now, Sold Out, etc.)
    tradeStatus: {
      type: String,
      enum: [
        "get_it_now",
        "sold_out",
        "out_of_stock",
        "coming_soon",
        "limited_offer",
        "negotiating",
      ],
      default: "get_it_now",
    },

    // Visibility Schedule - for time-limited trade movies
    isScheduled: { type: Boolean, default: false },
    visibleFrom: { type: Date, default: null },
    visibleUntil: { type: Date, default: null },
    autoDeleteOnExpiry: { type: Boolean, default: false },
  },
  {
    timestamps: true,
  },
);

// Indexes for better query performance
movieSchema.index({ title: "text", description: "text", tags: "text" });
movieSchema.index({ genres: 1 });
movieSchema.index({ languages: 1 });
movieSchema.index({ releaseDate: 1 });
movieSchema.index({ status: 1 });
movieSchema.index({ isActive: 1 });
movieSchema.index({ averageRating: -1 });
movieSchema.index({ imdbRating: -1 });
movieSchema.index({ vendorId: 1 });
movieSchema.index({ homeSection: 1 });
movieSchema.index({ tradeStatus: 1 });
movieSchema.index({ category: 1 });
movieSchema.index({ PopularGenres: 1 });
movieSchema.index({ PopularLanguages: 1 });
movieSchema.index({ homeBanner: 1 });
movieSchema.index({ sectionType: 1, order: 1 });
// Compound indexes matching hot public/vendor list + sort + scheduler queries
movieSchema.index({ isActive: 1, releaseDate: -1 });
movieSchema.index({ isActive: 1, status: 1, releaseDate: -1 });
movieSchema.index({ isActive: 1, homeSection: 1, order: 1 });
movieSchema.index({ isActive: 1, homeBanner: 1, order: 1 });
movieSchema.index({ vendorId: 1, releaseDate: -1 });
movieSchema.index({ isScheduled: 1, isActive: 1, visibleUntil: 1 });

// Pre-save middleware to calculate average rating
movieSchema.pre("save", function (this: any, next) {
  if (this.reviews && this.reviews.length > 0) {
    const totalRating = this.reviews.reduce(
      (sum: number, review: any) => sum + review.rating,
      0,
    );
    this.averageRating = totalRating / this.reviews.length;
    this.totalReviews = this.reviews.length;
  } else {
    this.averageRating = 0;
    this.totalReviews = 0;
  }
  next();
});

const Movie =
  (mongoose.models.Movie as mongoose.Model<IMovie>) ||
  mongoose.model<IMovie>("Movie", movieSchema);

export default Movie;
