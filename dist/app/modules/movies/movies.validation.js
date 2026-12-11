"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.MovieValidation = void 0;
const zod_1 = require("zod");
// ===================== Helpers =====================
// Mongo ObjectId string
const objectIdString = zod_1.z
    .string()
    .regex(/^[0-9a-fA-F]{24}$/, "Invalid ID format");
// Dropdown reference: accepts "", null, undefined or a valid ObjectId
const optionalRef = zod_1.z.preprocess((v) => (v === "" ? null : v), objectIdString.nullable().optional());
// Multi-select dropdown: accepts an array of ObjectIds, a single ObjectId,
// a "id1,id2" string, "", null or undefined. Always normalizes to string[]
// (undefined stays undefined so updates don't wipe existing values).
const objectIdArray = zod_1.z.preprocess((v) => {
    if (v === undefined)
        return undefined;
    if (v === null || v === "")
        return [];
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
}, zod_1.z.array(objectIdString).optional());
// Numbers that may arrive as strings from the admin form
const numberLike = (schema) => zod_1.z.preprocess((v) => (typeof v === "string" && v.trim() !== "" ? Number(v) : v), schema);
// Dates that may arrive as "" from the admin form
const nullableDateString = zod_1.z.preprocess((v) => (v === "" ? null : v), zod_1.z.string().nullable().optional());
// "a,b,c" or ["a","b","c"]
const listLike = zod_1.z.union([zod_1.z.string(), zod_1.z.array(zod_1.z.string())]);
const MOVIE_RATINGS = ["G", "PG", "PG-13", "R", "NC-17", "NR"];
const MOVIE_STATUS = ["upcoming", "released", "in_production"];
const TRADE_STATUS = [
    "get_it_now",
    "sold_out",
    "out_of_stock",
    "coming_soon",
    "limited_offer",
    "negotiating",
];
const SECTION_TYPES = ["vertical", "horizontal"];
// ===================== Sub schemas =====================
// Cast and Crew validation schema
const castCrewSchema = zod_1.z.object({
    name: zod_1.z.string().min(1, "Name is required"),
    role: zod_1.z.enum([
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
    characterName: zod_1.z.string().optional(),
    profileImage: zod_1.z.string().optional(),
    bio: zod_1.z.string().optional(),
    isMainCast: zod_1.z.boolean().optional(),
});
// Admin-panel simple cast schema
const simpleCastSchema = zod_1.z.object({
    name: zod_1.z.string().min(1, "Name is required"),
    type: zod_1.z.string().optional(),
    image: zod_1.z.string().optional(),
});
// Admin-panel simple crew schema
const simpleCrewSchema = zod_1.z.object({
    name: zod_1.z.string().min(1, "Name is required"),
    designation: zod_1.z.string().optional(),
    image: zod_1.z.string().optional(),
});
// Company schema
const companySchema = zod_1.z.object({
    productionHouse: zod_1.z.string().optional(),
    website: zod_1.z.string().optional(),
    address: zod_1.z.string().optional(),
    state: zod_1.z.string().optional(),
    phone: zod_1.z.string().optional(),
    email: zod_1.z.string().optional(),
});
// Country pricing schema
const countryPricingSchema = zod_1.z.object({
    countryCode: zod_1.z.string().min(1, "Country code is required"),
    countryName: zod_1.z.string().min(1, "Country name is required"),
    currency: zod_1.z.string().min(1, "Currency is required"),
    askingPrice: numberLike(zod_1.z.number().min(0)).optional(),
    negotiable: zod_1.z.boolean().optional(),
    notes: zod_1.z.string().optional(),
});
// Review validation schema
const reviewSchema = zod_1.z.object({
    userId: zod_1.z.string().min(1, "User ID is required"),
    userName: zod_1.z.string().min(1, "User name is required"),
    userImage: zod_1.z.string().optional(),
    rating: zod_1.z
        .number()
        .min(1, "Rating must be at least 1")
        .max(10, "Rating cannot exceed 10"),
    reviewText: zod_1.z.string().min(1, "Review text is required"),
    isVerified: zod_1.z.boolean().optional(),
    helpfulCount: zod_1.z.number().optional(),
});
// ===================== Movie body =====================
// Builds the movie body shape. On create, the model's required fields are
// required; on update everything is optional.
const buildMovieShape = (isCreate) => {
    const r = (schema) => isCreate ? schema : schema.optional();
    return {
        title: r(zod_1.z.string().min(1, "Movie title is required")),
        originalTitle: zod_1.z.string().optional(),
        MovieNameImg: zod_1.z.string().optional(),
        shortDesc: zod_1.z.string().optional(),
        description: r(zod_1.z.string().min(1, "Movie description is required")),
        releaseDate: r(zod_1.z.string().refine((date) => !isNaN(Date.parse(date)), {
            message: "Invalid release date format",
        })),
        duration: r(numberLike(zod_1.z.number().min(1, "Duration must be at least 1 minute"))),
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
        sectionType: zod_1.z.enum(SECTION_TYPES).optional(), // vertical | horizontal
        order: numberLike(zod_1.z.number().min(0, "Order cannot be negative")).optional(),
        homeBanner: zod_1.z.boolean().optional(), // show in the home page banner
        // Accept string ("a,b") or array; "geners" is the admin UI alias
        genres: listLike.optional(),
        geners: listLike.optional(),
        languages: isCreate
            ? zod_1.z.union([
                zod_1.z.string().min(1, "At least one language is required"),
                zod_1.z
                    .array(zod_1.z.string().min(1, "Language cannot be empty"))
                    .min(1, "At least one language is required"),
            ])
            : listLike.optional(),
        originalLanguage: zod_1.z.string().optional(),
        rating: zod_1.z.enum(MOVIE_RATINGS).optional(),
        imdbRating: numberLike(zod_1.z.number().min(0).max(10)).optional(),
        rottenTomatoesRating: numberLike(zod_1.z.number().min(0).max(100)).optional(),
        posterUrl: r(zod_1.z.string().min(1, "Poster URL is required")),
        backdropUrl: zod_1.z.string().optional(),
        trailerUrl: zod_1.z.string().optional(),
        cloudflareTrailerUid: zod_1.z.string().optional(),
        galleryImages: zod_1.z.array(zod_1.z.string()).optional(),
        budget: numberLike(zod_1.z.number().min(0)).optional(),
        boxOffice: numberLike(zod_1.z.number().min(0)).optional(),
        country: r(zod_1.z.string().min(1, "Country is required")),
        productionCompanies: zod_1.z.array(zod_1.z.string()).optional(),
        distributors: zod_1.z.array(zod_1.z.string()).optional(),
        castCrew: zod_1.z.array(castCrewSchema).optional(),
        formats: listLike.optional(),
        status: zod_1.z.enum(MOVIE_STATUS).optional(),
        isActive: zod_1.z.boolean().optional(),
        isScheduled: zod_1.z.boolean().optional(),
        visibleFrom: nullableDateString,
        visibleUntil: nullableDateString,
        autoDeleteOnExpiry: zod_1.z.boolean().optional(),
        tags: zod_1.z.array(zod_1.z.string()).optional(),
        awards: zod_1.z.array(zod_1.z.string()).optional(),
        // Admin-panel additional fields
        director: zod_1.z.string().optional(),
        producer: zod_1.z.string().optional(),
        productionCost: numberLike(zod_1.z.number().min(0)).optional(),
        uaCertification: zod_1.z.string().optional(),
        company: companySchema.optional(),
        cast: zod_1.z.array(simpleCastSchema).optional(),
        crew: zod_1.z.array(simpleCrewSchema).optional(),
        // Trade fields
        countryPricing: zod_1.z.array(countryPricingSchema).optional(),
        tradeStatus: zod_1.z.enum(TRADE_STATUS).optional(),
        // Loose company fields sent by the admin UI (mapped to `company` in controller)
        productionhouse: zod_1.z.string().optional(),
        productionHouse: zod_1.z.string().optional(),
        website: zod_1.z.string().optional(),
        address: zod_1.z.string().optional(),
        state: zod_1.z.string().optional(),
        phone: zod_1.z.string().optional(),
        email: zod_1.z.string().optional(),
    };
};
const hasList = (v) => Array.isArray(v) ? v.length > 0 : typeof v === "string" && v.trim() !== "";
// Create movie validation
const createMovieValidation = zod_1.z.object({
    body: zod_1.z
        .object(buildMovieShape(true))
        .refine((b) => hasList(b.genres) || hasList(b.geners), {
        message: "At least one genre is required",
        path: ["genres"],
    }),
});
// Update movie validation
const updateMovieValidation = zod_1.z.object({
    body: zod_1.z.object(buildMovieShape(false)),
});
// Add review validation
const addReviewValidation = zod_1.z.object({
    body: reviewSchema,
});
// Get movies query validation
const getMoviesValidation = zod_1.z.object({
    query: zod_1.z.object({
        page: zod_1.z.string().optional(),
        limit: zod_1.z.string().optional(),
        search: zod_1.z.string().optional(),
        genre: zod_1.z.string().optional(),
        language: zod_1.z.string().optional(),
        country: zod_1.z.string().optional(),
        category: objectIdString.optional(),
        homeSection: objectIdString.optional(),
        homeSectionTitle: objectIdString.optional(),
        sectionType: zod_1.z.enum(SECTION_TYPES).optional(),
        homeBanner: zod_1.z.enum(["true", "false"]).optional(),
        tradeStatus: zod_1.z.enum(TRADE_STATUS).optional(),
        status: zod_1.z.enum(MOVIE_STATUS).optional(),
        rating: zod_1.z.enum(MOVIE_RATINGS).optional(),
        releaseYear: zod_1.z.string().optional(),
        minRating: zod_1.z.string().optional(),
        maxRating: zod_1.z.string().optional(),
        format: zod_1.z.string().optional(),
        sortBy: zod_1.z
            .enum([
            "title",
            "releaseDate",
            "imdbRating",
            "averageRating",
            "createdAt",
            "order",
        ])
            .optional(),
        sortOrder: zod_1.z.enum(["asc", "desc"]).optional(),
    }),
});
exports.MovieValidation = {
    createMovieValidation,
    updateMovieValidation,
    addReviewValidation,
    getMoviesValidation,
};
