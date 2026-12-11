import { z } from "zod";

// ===================== Helpers =====================

// Mongo ObjectId string
const objectIdString = z
  .string()
  .regex(/^[0-9a-fA-F]{24}$/, "Invalid ID format");

// Dropdown reference: accepts "", null, undefined or a valid ObjectId
const optionalRef = z.preprocess(
  (v) => (v === "" ? null : v),
  objectIdString.nullable().optional(),
);

// Multi-select dropdown: accepts an array of ObjectIds, a single ObjectId,
// a "id1,id2" string, "", null or undefined. Always normalizes to string[]
// (undefined stays undefined so updates don't wipe existing values).
const objectIdArray = z.preprocess((v) => {
  if (v === undefined) return undefined;
  if (v === null || v === "") return [];
  if (typeof v === "string") {
    return v
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
  }
  if (Array.isArray(v)) {
    return v
      .map((s) => (typeof s === "string" ? s.trim() : s))
      .filter((s) => s !== "" && s !== null && s !== undefined);
  }
  return v;
}, z.array(objectIdString).optional());

// Numbers that may arrive as strings from the admin form
const numberLike = (schema: z.ZodNumber) =>
  z.preprocess(
    (v) => (typeof v === "string" && v.trim() !== "" ? Number(v) : v),
    schema,
  );

// Dates that may arrive as "" from the admin form
const nullableDateString = z.preprocess(
  (v) => (v === "" ? null : v),
  z.string().nullable().optional(),
);

// "a,b,c" or ["a","b","c"]
const listLike = z.union([z.string(), z.array(z.string())]);

const MOVIE_RATINGS = ["G", "PG", "PG-13", "R", "NC-17", "NR"] as const;
const MOVIE_STATUS = ["upcoming", "released", "in_production"] as const;
const TRADE_STATUS = [
  "get_it_now",
  "sold_out",
  "out_of_stock",
  "coming_soon",
  "limited_offer",
  "negotiating",
] as const;
const SECTION_TYPES = ["vertical", "horizontal"] as const;

// ===================== Sub schemas =====================

// Cast and Crew validation schema
const castCrewSchema = z.object({
  name: z.string().min(1, "Name is required"),
  role: z.enum([
    "actor",
    "actress",
    "director",
    "producer",
    "writer",
    "cinematographer",
    "music_director",
    "editor",
    "other",
  ]),
  characterName: z.string().optional(),
  profileImage: z.string().optional(),
  bio: z.string().optional(),
  isMainCast: z.boolean().optional(),
});

// Admin-panel simple cast schema
const simpleCastSchema = z.object({
  name: z.string().min(1, "Name is required"),
  type: z.string().optional(),
  image: z.string().optional(),
});

// Admin-panel simple crew schema
const simpleCrewSchema = z.object({
  name: z.string().min(1, "Name is required"),
  designation: z.string().optional(),
  image: z.string().optional(),
});

// Company schema
const companySchema = z.object({
  productionHouse: z.string().optional(),
  website: z.string().optional(),
  address: z.string().optional(),
  state: z.string().optional(),
  phone: z.string().optional(),
  email: z.string().optional(),
});

// Country pricing schema
const countryPricingSchema = z.object({
  countryCode: z.string().min(1, "Country code is required"),
  countryName: z.string().min(1, "Country name is required"),
  currency: z.string().min(1, "Currency is required"),
  askingPrice: numberLike(z.number().min(0)).optional(),
  negotiable: z.boolean().optional(),
  notes: z.string().optional(),
});

// Review validation schema
const reviewSchema = z.object({
  userId: z.string().min(1, "User ID is required"),
  userName: z.string().min(1, "User name is required"),
  userImage: z.string().optional(),
  rating: z
    .number()
    .min(1, "Rating must be at least 1")
    .max(10, "Rating cannot exceed 10"),
  reviewText: z.string().min(1, "Review text is required"),
  isVerified: z.boolean().optional(),
  helpfulCount: z.number().optional(),
});

// ===================== Movie body =====================

// Builds the movie body shape. On create, the model's required fields are
// required; on update everything is optional.
const buildMovieShape = (isCreate: boolean) => {
  const r = <T extends z.ZodTypeAny>(schema: T) =>
    isCreate ? schema : schema.optional();

  return {
    title: r(z.string().min(1, "Movie title is required")),
    originalTitle: z.string().optional(),
    MovieNameImg: z.string().optional(),
    shortDesc: z.string().optional(),
    description: r(z.string().min(1, "Movie description is required")),
    releaseDate: r(
      z.string().refine((date) => !isNaN(Date.parse(date)), {
        message: "Invalid release date format",
      }),
    ),
    duration: r(
      numberLike(z.number().min(1, "Duration must be at least 1 minute")),
    ),

    // ---------- Dropdown references (ObjectId from dropdown) ----------
    homeSection: optionalRef, // SectionDivider
    homeSectionTitle: optionalRef, // SectionTitle
    PopularGenres: objectIdArray, // PopularGeners (multi-select)
    PopularLanguages: objectIdArray, // PopularLanguage (multi-select)
    category: optionalRef, // MovieCategory
    // Old payload names (controller maps them to homeSection / homeSectionTitle)
    sectionDivider: optionalRef,
    sectionTitle: optionalRef,

    // ---------- Home page placement ----------
    sectionType: z.enum(SECTION_TYPES).optional(), // vertical | horizontal
    order: numberLike(z.number().min(0, "Order cannot be negative")).optional(),
    homeBanner: z.boolean().optional(), // show in the home page banner

    // Accept string ("a,b") or array; "geners" is the admin UI alias
    genres: listLike.optional(),
    geners: listLike.optional(),
    languages: isCreate
      ? z.union([
          z.string().min(1, "At least one language is required"),
          z
            .array(z.string().min(1, "Language cannot be empty"))
            .min(1, "At least one language is required"),
        ])
      : listLike.optional(),
    originalLanguage: z.string().optional(),
    rating: z.enum(MOVIE_RATINGS).optional(),
    imdbRating: numberLike(z.number().min(0).max(10)).optional(),
    rottenTomatoesRating: numberLike(z.number().min(0).max(100)).optional(),
    posterUrl: r(z.string().min(1, "Poster URL is required")),
    backdropUrl: z.string().optional(),
    trailerUrl: z.string().optional(),
    cloudflareTrailerUid: z.string().optional(),
    galleryImages: z.array(z.string()).optional(),
    budget: numberLike(z.number().min(0)).optional(),
    boxOffice: numberLike(z.number().min(0)).optional(),
    country: r(z.string().min(1, "Country is required")),
    productionCompanies: z.array(z.string()).optional(),
    distributors: z.array(z.string()).optional(),
    castCrew: z.array(castCrewSchema).optional(),
    formats: listLike.optional(),
    status: z.enum(MOVIE_STATUS).optional(),
    isActive: z.boolean().optional(),
    isScheduled: z.boolean().optional(),
    visibleFrom: nullableDateString,
    visibleUntil: nullableDateString,
    autoDeleteOnExpiry: z.boolean().optional(),
    tags: z.array(z.string()).optional(),
    awards: z.array(z.string()).optional(),

    // Admin-panel additional fields
    director: z.string().optional(),
    producer: z.string().optional(),
    productionCost: numberLike(z.number().min(0)).optional(),
    uaCertification: z.string().optional(),
    company: companySchema.optional(),
    cast: z.array(simpleCastSchema).optional(),
    crew: z.array(simpleCrewSchema).optional(),

    // Trade fields
    countryPricing: z.array(countryPricingSchema).optional(),
    tradeStatus: z.enum(TRADE_STATUS).optional(),

    // Loose company fields sent by the admin UI (mapped to `company` in controller)
    productionhouse: z.string().optional(),
    productionHouse: z.string().optional(),
    website: z.string().optional(),
    address: z.string().optional(),
    state: z.string().optional(),
    phone: z.string().optional(),
    email: z.string().optional(),
  };
};

const hasList = (v: unknown) =>
  Array.isArray(v) ? v.length > 0 : typeof v === "string" && v.trim() !== "";

// Create movie validation
const createMovieValidation = z.object({
  body: z
    .object(buildMovieShape(true))
    .refine((b) => hasList(b.genres) || hasList(b.geners), {
      message: "At least one genre is required",
      path: ["genres"],
    }),
});

// Update movie validation
const updateMovieValidation = z.object({
  body: z.object(buildMovieShape(false)),
});

// Add review validation
const addReviewValidation = z.object({
  body: reviewSchema,
});

// Get movies query validation
const getMoviesValidation = z.object({
  query: z.object({
    page: z.string().optional(),
    limit: z.string().optional(),
    search: z.string().optional(),
    genre: z.string().optional(),
    language: z.string().optional(),
    country: z.string().optional(),
    category: objectIdString.optional(),
    homeSection: objectIdString.optional(),
    homeSectionTitle: objectIdString.optional(),
    sectionType: z.enum(SECTION_TYPES).optional(),
    homeBanner: z.enum(["true", "false"]).optional(),
    tradeStatus: z.enum(TRADE_STATUS).optional(),
    status: z.enum(MOVIE_STATUS).optional(),
    rating: z.enum(MOVIE_RATINGS).optional(),
    releaseYear: z.string().optional(),
    minRating: z.string().optional(),
    maxRating: z.string().optional(),
    format: z.string().optional(),
    sortBy: z
      .enum([
        "title",
        "releaseDate",
        "imdbRating",
        "averageRating",
        "createdAt",
        "order",
      ])
      .optional(),
    sortOrder: z.enum(["asc", "desc"]).optional(),
  }),
});

export const MovieValidation = {
  createMovieValidation,
  updateMovieValidation,
  addReviewValidation,
  getMoviesValidation,
};
