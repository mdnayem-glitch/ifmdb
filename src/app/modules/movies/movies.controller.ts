import { Request, Response } from "express";
import mongoose from "mongoose";
import multer from "multer";
import { v2 as cloudinary } from "cloudinary";
import httpStatus from "http-status";
import Movie from "./movies.model";
import { catchAsync } from "../../utils/catchAsync";
import { sendResponse } from "../../utils/sendResponse";
import { MovieCategory } from "./movieCategory.model";
import { userInterface } from "../../middlewares/userInterface";
import { getBlockedVendorUserIds } from "../vendor/vendor-block.util";
import { getExpiredFilmTradeVendorIds } from "../vendor/subscription.util";
import {
  populateWithRefCache,
  invalidateRefCache,
  CachedPopulateSpec,
} from "../../utils/refCache";

// ===================== Category image upload =====================
const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];
const CATEGORY_FOLDER = "moviemart/categories";

// Keep the file in memory, then send it to Cloudinary (nothing saved locally)
const categoryUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 2 * 1024 * 1024 }, // 2 MB
  fileFilter: (_req, file, cb) => {
    if (IMAGE_TYPES.includes(file.mimetype)) return cb(null, true);
    cb(new Error("Only JPG, PNG, WEBP or GIF images are allowed"));
  },
}).single("categoryImg");

const uploadCategoryImg = (req: Request, res: Response, next: any) => {
  categoryUpload(req, res, (err: any) => {
    if (!err) return next();
    return sendResponse(res, {
      statusCode: httpStatus.BAD_REQUEST,
      success: false,
      message:
        err.code === "LIMIT_FILE_SIZE"
          ? "Image must be 2 MB or smaller"
          : err.message,
      data: null,
    });
  });
};

// Configured once on first use (avoid calling cloudinary.config on every request)
let cloudinaryConfigured = false;
const getCloudinary = () => {
  if (!cloudinaryConfigured) {
    cloudinary.config({
      cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
      api_key: process.env.CLOUDINARY_API_KEY,
      api_secret: process.env.CLOUDINARY_API_SECRET,
      secure: true,
    });
    cloudinaryConfigured = true;
  }
  return cloudinary;
};

const uploadToCloudinary = (buffer: Buffer) =>
  new Promise<string>((resolve, reject) => {
    getCloudinary()
      .uploader.upload_stream(
        { folder: CATEGORY_FOLDER, resource_type: "image" },
        (error, result) => {
          if (error || !result) {
            return reject(error || new Error("Image upload failed"));
          }
          resolve(result.secure_url);
        },
      )
      .end(buffer);
  });

// Best-effort delete; ignores URLs that are not our Cloudinary uploads
const removeFromCloudinary = async (url?: string) => {
  if (!url || !url.includes("res.cloudinary.com")) return;
  const match = url.match(new RegExp(`(${CATEGORY_FOLDER}/[^/.]+)\\.\\w+$`));
  if (!match) return;
  try {
    await getCloudinary().uploader.destroy(match[1]);
  } catch (error) {
    console.error("Cloudinary delete failed:", error);
  }
};

// ===================== Helpers =====================

const escapeRegex = (value: string) =>
  value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const isId = (value: unknown): boolean =>
  typeof value === "string" && mongoose.isValidObjectId(value);

// Sends a 400 for a bad :id param. Returns true when the response was sent.
const rejectBadId = (res: Response, id: unknown, label = "movie") => {
  if (isId(id)) return false;
  sendResponse(res, {
    statusCode: httpStatus.BAD_REQUEST,
    success: false,
    message: `Invalid ${label} id`,
    data: null,
  });
  return true;
};

const toList = (value: any) =>
  typeof value === "string"
    ? value
        .split(",")
        .map((s: string) => s.trim())
        .filter(Boolean)
    : value;

const NUMBER_FIELDS = [
  "duration",
  "imdbRating",
  "rottenTomatoesRating",
  "budget",
  "boxOffice",
  "productionCost",
  "order",
];

// Reference (dropdown) fields from the movie model (ObjectId, optional)
const REF_FIELDS = ["homeSection", "homeSectionTitle", "category"];

// Multiselect reference fields (arrays of ObjectId)
const MULTI_REF_FIELDS = ["PopularGenres", "PopularLanguages"];

// "model" must match mongoose.model("<name>")
const POPULATE_SPECS: CachedPopulateSpec[] = [
  { path: "category", model: "MovieCategory", select: "title categoryImg" },
  {
    path: "PopularGenres",
    model: "PopularGeners",
    select: "title img",
    isArray: true,
  },
  {
    path: "PopularLanguages",
    model: "PopularLanguage",
    select: "title img",
    isArray: true,
  },
  { path: "homeSection", model: "SectionDivider" },
  { path: "homeSectionTitle", model: "SectionTitle" },
];

// Old movies can hold "" (or a single id) in reference fields. Populate would
// look up _id "" and throw "Invalid _id: .", so bad values are removed first.
const cleanRefs = (doc: any) => {
  if (!doc || typeof doc !== "object") return doc;

  REF_FIELDS.forEach((k) => {
    const v = doc[k];
    if (v === "" || (typeof v === "string" && !mongoose.isValidObjectId(v))) {
      doc[k] = null;
    }
  });

  MULTI_REF_FIELDS.forEach((k) => {
    const raw = doc[k];
    const list = Array.isArray(raw)
      ? raw
      : raw == null || raw === ""
        ? []
        : [raw];
    doc[k] = list.filter((v: any) => v && mongoose.isValidObjectId(v));
  });

  return doc;
};

// Populates plain (lean) documents after cleaning their reference fields using
// cached taxonomy/section maps (eliminates 5 redundant DB queries per list call).
const populateSafe = async (docs: any) => {
  const list = Array.isArray(docs) ? docs : docs ? [docs] : [];
  list.forEach(cleanRefs);
  if (list.length > 0) await populateWithRefCache(list, POPULATE_SPECS);
  return docs;
};

const DATE_FIELDS = ["visibleFrom", "visibleUntil"];

const LOOSE_COMPANY_FIELDS = [
  "productionhouse",
  "productionHouse",
  "website",
  "address",
  "state",
  "phone",
  "email",
];

// Normalizes the admin UI payload so it matches the movie model.
// Used by both create and update.
const normalizeMoviePayload = (input: any) => {
  const data: any = { ...input };

  // Old names -> new names (sectionDivider -> homeSection, sectionTitle -> homeSectionTitle)
  if (data.sectionDivider !== undefined) {
    if (data.homeSection === undefined) data.homeSection = data.sectionDivider;
    delete data.sectionDivider;
  }
  if (data.sectionTitle !== undefined) {
    if (data.homeSectionTitle === undefined)
      data.homeSectionTitle = data.sectionTitle;
    delete data.sectionTitle;
  }

  // Alias 'geners' -> 'genres'
  if (data.geners !== undefined) {
    if (!data.genres) data.genres = data.geners;
    delete data.geners;
  }

  // Array fields (accept "a,b,c" or array)
  ["genres", "languages", "formats"].forEach((k) => {
    if (data[k] === undefined) return;
    const list = toList(data[k]);
    if (!Array.isArray(list)) {
      data[k] = list;
      return;
    }
    // ignore case and extra spaces when removing duplicates
    const seen = new Map<string, string>();
    list.forEach((item: any) => {
      const v = String(item ?? "").trim();
      if (v && !seen.has(v.toLowerCase())) seen.set(v.toLowerCase(), v);
    });
    data[k] = Array.from(seen.values());
  });

  // Number fields that might arrive as strings
  NUMBER_FIELDS.forEach((k) => {
    if (data[k] !== undefined && typeof data[k] === "string") {
      const n = Number(data[k]);
      if (!Number.isNaN(n)) data[k] = n;
    }
  });

  // Single references: "" / invalid -> null, populated object -> its _id
  REF_FIELDS.forEach((k) => {
    if (data[k] === undefined) return;
    let v = data[k];
    if (v && typeof v === "object" && v._id) v = v._id;
    data[k] = v && mongoose.isValidObjectId(String(v)) ? String(v) : null;
  });

  // Empty schedule dates -> null
  DATE_FIELDS.forEach((k) => {
    if (data[k] === "") data[k] = null;
  });

  // Company mapping from UI
  const hasCompanyFields = LOOSE_COMPANY_FIELDS.some(
    (k) => data[k] !== undefined,
  );
  if (hasCompanyFields) {
    data.company = {
      productionHouse: data.productionhouse || data.productionHouse || "",
      website: data.website || "",
      address: data.address || "",
      state: data.state || "",
      phone: data.phone || "",
      email: data.email || "",
    };
    // Do not persist the loose fields
    LOOSE_COMPANY_FIELDS.forEach((k) => delete data[k]);
  }

  // Accept an array, "id1,id2" or populated objects; keep valid ids only
  MULTI_REF_FIELDS.forEach((k) => {
    if (data[k] === undefined) return;
    const list = Array.isArray(data[k])
      ? data[k]
      : String(data[k] ?? "").split(",");
    const ids = list
      .map((v: any) => String(v?._id ?? v ?? "").trim())
      .filter((v: string) => mongoose.isValidObjectId(v));
    data[k] = Array.from(new Set(ids)); // remove duplicate ids
  });

  return data;
};

// Adds an extra clause to filter.$and without overwriting existing ones
const addAnd = (filter: any, clause: any) => {
  filter.$and = [...(filter.$and || []), clause];
};

// Filter for public (non admin / non vendor) listings:
// active + inside visibility schedule + not blocked / expired vendors.
// vendorId is null for admin-created movies, which $nin preserves.
const buildPublicFilter = async () => {
  const now = new Date();
  const filter: any = { isActive: true };

  addAnd(filter, {
    $or: [
      { isScheduled: { $ne: true } },
      {
        isScheduled: true,
        $and: [
          { $or: [{ visibleFrom: null }, { visibleFrom: { $lte: now } }] },
          { $or: [{ visibleUntil: null }, { visibleUntil: { $gt: now } }] },
        ],
      },
    ],
  });

  const [blockedVendorIds, expiredFilmTradeIds] = await Promise.all([
    getBlockedVendorUserIds(),
    getExpiredFilmTradeVendorIds(),
  ]);
  const hiddenIds = Array.from(
    new Set([
      ...blockedVendorIds.map(String),
      ...expiredFilmTradeIds.map(String),
    ]),
  );
  if (hiddenIds.length > 0) {
    filter.vendorId = { $nin: hiddenIds };
  }

  return filter;
};

const buildMeta = (page: number, limit: number, total: number) => ({
  page,
  limit,
  total,
  totalPages: Math.ceil(total / limit),
});

// ===================== Form dropdown options =====================

// Model names must match mongoose.model("<name>") in your project
const REF_MODEL_NAMES = {
  categories: "MovieCategory",
  homeSections: "SectionDivider",
  homeSectionTitles: "SectionTitle",
  popularGenres: "PopularGeners",
  popularLanguages: "PopularLanguage",
};

// First string field found on the document is used as the dropdown label
const LABEL_KEYS = [
  "title",
  "name",
  "sectionName",
  "sectionTitle",
  "genre",
  "language",
  "label",
];

const loadRefOptions = async (modelName: string) => {
  if (!mongoose.modelNames().includes(modelName)) return [];
  const Model: any = mongoose.model(modelName);

  const filter: any = {};
  if (Model.schema.path("isDeleted")) filter.isDeleted = false;
  const statusPath: any = Model.schema.path("status");
  if (statusPath?.enumValues?.includes("active")) filter.status = "active";

  const docs = await Model.find(filter).sort({ createdAt: -1 }).lean();
  const options = docs.map((d: any) => {
    const key = LABEL_KEYS.find(
      (k) => typeof d[k] === "string" && d[k].trim() !== "",
    );
    return { value: String(d._id), label: key ? d[key] : String(d._id) };
  });

  // Show each title once, even if the collection has repeated records
  const seen = new Set<string>();
  return options.filter((o: { label: string }) => {
    const name = o.label.trim().toLowerCase();
    if (seen.has(name)) return false;
    seen.add(name);
    return true;
  });
};

const toOptions = (arr: readonly string[]) =>
  arr.map((v) => ({ value: v, label: v }));

// One call -> every dropdown needed on the Add / Edit Movie form
const getMovieFormOptions = catchAsync(async (_req: Request, res: Response) => {
  const [
    categories,
    homeSections,
    homeSectionTitles,
    popularGenres,
    popularLanguages,
  ] = await Promise.all([
    loadRefOptions(REF_MODEL_NAMES.categories),
    loadRefOptions(REF_MODEL_NAMES.homeSections),
    loadRefOptions(REF_MODEL_NAMES.homeSectionTitles),
    loadRefOptions(REF_MODEL_NAMES.popularGenres),
    loadRefOptions(REF_MODEL_NAMES.popularLanguages),
  ]);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Movie form options retrieved successfully",
    data: {
      // from DB (ObjectId dropdowns)
      category: categories,
      homeSection: homeSections,
      homeSectionTitle: homeSectionTitles,
      PopularGenres: popularGenres,
      PopularLanguages: popularLanguages,
      // from model enums
      rating: toOptions(["G", "PG", "PG-13", "R", "NC-17", "NR"]),
      status: toOptions(["upcoming", "released", "in_production"]),
      sectionType: toOptions(["vertical", "horizontal"]),
      tradeStatus: toOptions([
        "get_it_now",
        "sold_out",
        "out_of_stock",
        "coming_soon",
        "limited_offer",
        "negotiating",
      ]),
      castCrewRole: toOptions([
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
      formats: toOptions(["2D", "3D", "IMAX", "4DX", "Dolby Atmos"]),
    },
  });
});

// ===================== Movies =====================

// Create a new movie
const createMovie = catchAsync(async (req: Request, res: Response) => {
  const user = (req as userInterface).user;
  const normalized = normalizeMoviePayload(req.body);

  // Never trust ownership / computed fields from the client
  delete normalized.reviews;
  delete normalized.averageRating;
  delete normalized.totalReviews;
  if (!user || user.role !== "admin") delete normalized.vendorId;

  // If user is a vendor, add vendorId to the movie and enforce an active
  // film_trade subscription — vendors cannot add movies once expired.
  if (user && user.role === "vendor") {
    const expiredIds = await getExpiredFilmTradeVendorIds();
    if (expiredIds.some((id) => String(id) === String(user._id))) {
      return sendResponse(res, {
        statusCode: httpStatus.FORBIDDEN,
        success: false,
        message:
          "Your film trade subscription has expired. Please renew to add movies.",
        data: null,
      });
    }
    normalized.vendorId = user._id;
  }

  const newMovie = await Movie.create(normalized);
  const created = await Movie.findById(newMovie._id).lean();
  await populateSafe(created);

  sendResponse(res, {
    statusCode: httpStatus.CREATED,
    success: true,
    message: "Movie created successfully",
    data: created,
  });
});

// Get all movies with filtering, searching, and pagination
const getAllMovies = catchAsync(async (req: Request, res: Response) => {
  const user = (req as userInterface).user;
  const {
    page = 1,
    limit = 10,
    search,
    genre,
    language,
    country,
    category,
    homeSection,
    homeSectionTitle,
    sectionType,
    homeBanner,
    tradeStatus,
    status,
    rating,
    releaseYear,
    minRating,
    maxRating,
    format,
    sortBy = "releaseDate",
    sortOrder = "desc",
  } = req.query;

  const pageNum = parseInt(page as string) || 1;
  const limitNum = parseInt(limit as string) || 10;
  const skip = (pageNum - 1) * limitNum;

  const isAdmin = !!user && user.role === "admin";
  const isVendor = !!user && user.role === "vendor";

  // Admin sees ALL movies (active + inactive)
  // Vendor sees only their own movies (all statuses)
  // Public sees only active + visible movies
  let filter: any;
  if (isAdmin) {
    filter = {};
  } else if (isVendor) {
    filter = { vendorId: user!._id };
  } else {
    filter = await buildPublicFilter();
  }

  if (search) {
    const safe = escapeRegex(search as string);
    addAnd(filter, {
      $or: [
        { title: { $regex: safe, $options: "i" } },
        { originalTitle: { $regex: safe, $options: "i" } },
        { shortDesc: { $regex: safe, $options: "i" } },
        { description: { $regex: safe, $options: "i" } },
        { tags: { $in: [new RegExp(safe, "i")] } },
        { "castCrew.name": { $regex: safe, $options: "i" } },
        { "cast.name": { $regex: safe, $options: "i" } },
        { director: { $regex: safe, $options: "i" } },
      ],
    });
  }

  if (genre) filter.genres = { $in: [genre] };
  if (language) filter.languages = { $in: [language] };
  if (country)
    filter.country = { $regex: escapeRegex(country as string), $options: "i" };
  // Reference filters are applied only when they are real ids
  if (isId(category)) filter.category = category;
  if (isId(homeSection)) filter.homeSection = homeSection;
  if (isId(homeSectionTitle)) filter.homeSectionTitle = homeSectionTitle;
  // Movies saved before sectionType existed count as "vertical"
  if (sectionType === "vertical") {
    addAnd(filter, {
      $or: [{ sectionType: "vertical" }, { sectionType: { $exists: false } }],
    });
  } else if (sectionType === "horizontal") {
    filter.sectionType = "horizontal";
  }
  // Movies saved before homeBanner existed count as "not a banner"
  if (homeBanner === "true") filter.homeBanner = true;
  else if (homeBanner === "false") filter.homeBanner = { $ne: true };
  if (tradeStatus) filter.tradeStatus = tradeStatus;
  if (status) filter.status = status;
  if (rating) filter.rating = rating;
  if (format) filter.formats = { $in: [format] };

  // Release year filter
  if (releaseYear) {
    const year = parseInt(releaseYear as string);
    const startDate = new Date(year, 0, 1);
    const endDate = new Date(year + 1, 0, 1);
    filter.releaseDate = { $gte: startDate, $lt: endDate };
  }

  // Rating range filter
  if (minRating || maxRating) {
    filter.imdbRating = {};
    if (minRating) filter.imdbRating.$gte = parseFloat(minRating as string);
    if (maxRating) filter.imdbRating.$lte = parseFloat(maxRating as string);
  }

  // Sort options
  const sortOptions: any = {};
  sortOptions[sortBy as string] = sortOrder === "desc" ? -1 : 1;

  const [movies, total] = await Promise.all([
    Movie.find(filter).sort(sortOptions).skip(skip).limit(limitNum).lean(),
    Movie.countDocuments(filter),
  ]);
  await populateSafe(movies);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Movies retrieved successfully",
    data: movies,
    meta: buildMeta(pageNum, limitNum, total),
  });
});

// Get single movie by ID
const getMovieById = catchAsync(async (req: Request, res: Response) => {
  const user = (req as userInterface).user;
  const { id } = req.params;
  if (rejectBadId(res, id)) return;

  const movie: any = await Movie.findById(id).lean();

  const isAdminOrVendor =
    !!user && (user.role === "admin" || user.role === "vendor");

  if (!movie || (!isAdminOrVendor && !movie.isActive)) {
    return sendResponse(res, {
      statusCode: httpStatus.NOT_FOUND,
      success: false,
      message: "Movie not found",
      data: null,
    });
  }

  // Check visibility schedule for public access
  if (!isAdminOrVendor && movie.isScheduled) {
    const now = new Date();
    if (movie.visibleFrom && now < movie.visibleFrom) {
      return sendResponse(res, {
        statusCode: httpStatus.FORBIDDEN,
        success: false,
        message: `This movie will be visible from ${movie.visibleFrom.toLocaleString()}`,
        data: { visibleFrom: movie.visibleFrom },
      });
    }
    if (movie.visibleUntil && now > movie.visibleUntil) {
      return sendResponse(res, {
        statusCode: httpStatus.GONE,
        success: false,
        message: "This movie is no longer available",
        data: { expiredAt: movie.visibleUntil },
      });
    }
  }

  await populateSafe(movie);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Movie retrieved successfully",
    data: movie,
  });
});

// Update movie
const updateMovie = catchAsync(async (req: Request, res: Response) => {
  const user = (req as userInterface).user;
  const { id } = req.params;
  if (rejectBadId(res, id)) return;

  const updateData = normalizeMoviePayload(req.body);

  // Computed fields are never set by the client
  delete updateData.reviews;
  delete updateData.averageRating;
  delete updateData.totalReviews;
  delete updateData._id;

  const existing = await Movie.findById(id).select("vendorId").lean();
  if (!existing) {
    return sendResponse(res, {
      statusCode: httpStatus.NOT_FOUND,
      success: false,
      message: "Movie not found",
      data: null,
    });
  }

  // Vendors can only edit their own movies and cannot change ownership
  if (user && user.role === "vendor") {
    if (String((existing as any).vendorId) !== String(user._id)) {
      return sendResponse(res, {
        statusCode: httpStatus.FORBIDDEN,
        success: false,
        message: "You can only update your own movies",
        data: null,
      });
    }
  }
  if (!user || user.role !== "admin") delete updateData.vendorId;

  const updatedMovie = await Movie.findByIdAndUpdate(id, updateData, {
    new: true,
    runValidators: true,
  }).lean();
  await populateSafe(updatedMovie);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Movie updated successfully",
    data: updatedMovie,
  });
});

// Delete movie (hard delete)
const deleteMovie = catchAsync(async (req: Request, res: Response) => {
  const user = (req as userInterface).user;
  const { id } = req.params;
  if (rejectBadId(res, id)) return;

  const existing = await Movie.findById(id).select("vendorId").lean();
  if (!existing) {
    return sendResponse(res, {
      statusCode: httpStatus.NOT_FOUND,
      success: false,
      message: "Movie not found",
      data: null,
    });
  }

  if (user && user.role === "vendor") {
    if (String((existing as any).vendorId) !== String(user._id)) {
      return sendResponse(res, {
        statusCode: httpStatus.FORBIDDEN,
        success: false,
        message: "You can only delete your own movies",
        data: null,
      });
    }
  }

  const deletedMovie = await Movie.findByIdAndDelete(id);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Movie deleted successfully",
    data: deletedMovie,
  });
});

// Add review to movie
const addReview = catchAsync(async (req: Request, res: Response) => {
  const { id } = req.params;
  if (rejectBadId(res, id)) return;
  const reviewData = req.body;

  const movie = await Movie.findById(id);

  if (!movie) {
    return sendResponse(res, {
      statusCode: httpStatus.NOT_FOUND,
      success: false,
      message: "Movie not found",
      data: null,
    });
  }

  // Check if user already reviewed this movie
  const existingReview = movie.reviews.find(
    (review: any) => review.userId.toString() === reviewData.userId,
  );

  if (existingReview) {
    return sendResponse(res, {
      statusCode: httpStatus.BAD_REQUEST,
      success: false,
      message: "User has already reviewed this movie",
      data: null,
    });
  }

  movie.reviews.push(reviewData);
  await movie.save(); // pre-save recalculates averageRating / totalReviews

  sendResponse(res, {
    statusCode: httpStatus.CREATED,
    success: true,
    message: "Review added successfully",
    data: movie,
  });
});

// Get movie reviews
const getMovieReviews = catchAsync(async (req: Request, res: Response) => {
  const { id } = req.params;
  if (rejectBadId(res, id)) return;
  const {
    page = 1,
    limit = 10,
    sortBy = "createdAt",
    sortOrder = "desc",
  } = req.query;

  const pageNum = parseInt(page as string) || 1;
  const limitNum = parseInt(limit as string) || 10;
  const skip = (pageNum - 1) * limitNum;

  const movie: any = await Movie.findById(id)
    .select("reviews averageRating totalReviews")
    .lean();

  if (!movie) {
    return sendResponse(res, {
      statusCode: httpStatus.NOT_FOUND,
      success: false,
      message: "Movie not found",
      data: null,
    });
  }

  const reviews: any[] = movie.reviews ?? [];

  // Sort a copy of the reviews
  const sortedReviews = [...reviews].sort((a: any, b: any) => {
    const aValue = a[sortBy as string];
    const bValue = b[sortBy as string];

    if (sortOrder === "desc") {
      return bValue > aValue ? 1 : -1;
    }
    return aValue > bValue ? 1 : -1;
  });

  // Paginate reviews
  const paginatedReviews = sortedReviews.slice(skip, skip + limitNum);
  const total = reviews.length;

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Movie reviews retrieved successfully",
    data: paginatedReviews,
    meta: {
      ...buildMeta(pageNum, limitNum, total),
      averageRating: movie.averageRating,
      totalReviews: movie.totalReviews,
    },
  });
});

// Get movies by genre
const getMoviesByGenre = catchAsync(async (req: Request, res: Response) => {
  const { genre } = req.params;
  const { page = 1, limit = 10 } = req.query;

  const pageNum = parseInt(page as string) || 1;
  const limitNum = parseInt(limit as string) || 10;
  const skip = (pageNum - 1) * limitNum;

  const filter = {
    ...(await buildPublicFilter()),
    genres: { $in: [genre] },
    status: "released",
  };

  const [movies, total] = await Promise.all([
    Movie.find(filter)
      .sort({ averageRating: -1, imdbRating: -1 })
      .skip(skip)
      .limit(limitNum)
      .lean(),
    Movie.countDocuments(filter),
  ]);
  await populateSafe(movies);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: `${genre} movies retrieved successfully`,
    data: movies,
    meta: buildMeta(pageNum, limitNum, total),
  });
});

// Get upcoming movies
const getUpcomingMovies = catchAsync(async (req: Request, res: Response) => {
  const { page = 1, limit = 10 } = req.query;

  const pageNum = parseInt(page as string) || 1;
  const limitNum = parseInt(limit as string) || 10;
  const skip = (pageNum - 1) * limitNum;

  const filter = {
    ...(await buildPublicFilter()),
    releaseDate: { $gte: new Date() },
    status: "upcoming",
  };

  const [movies, total] = await Promise.all([
    Movie.find(filter)
      .sort({ releaseDate: 1 })
      .skip(skip)
      .limit(limitNum)
      .lean(),
    Movie.countDocuments(filter),
  ]);
  await populateSafe(movies);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Upcoming movies retrieved successfully",
    data: movies,
    meta: buildMeta(pageNum, limitNum, total),
  });
});

// Get top rated movies
const getTopRatedMovies = catchAsync(async (req: Request, res: Response) => {
  const { page = 1, limit = 10 } = req.query;

  const pageNum = parseInt(page as string) || 1;
  const limitNum = parseInt(limit as string) || 10;
  const skip = (pageNum - 1) * limitNum;

  const filter = {
    ...(await buildPublicFilter()),
    status: "released",
    averageRating: { $gte: 7 },
  };

  const [movies, total] = await Promise.all([
    Movie.find(filter)
      .sort({ averageRating: -1, imdbRating: -1 })
      .skip(skip)
      .limit(limitNum)
      .lean(),
    Movie.countDocuments(filter),
  ]);
  await populateSafe(movies);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Top rated movies retrieved successfully",
    data: movies,
    meta: buildMeta(pageNum, limitNum, total),
  });
});

// Get movie cast and crew
const getMovieCastCrew = catchAsync(async (req: Request, res: Response) => {
  const { id } = req.params;
  if (rejectBadId(res, id)) return;
  const { role } = req.query;

  const movie = await Movie.findById(id).select("castCrew title").lean();

  if (!movie) {
    return sendResponse(res, {
      statusCode: httpStatus.NOT_FOUND,
      success: false,
      message: "Movie not found",
      data: null,
    });
  }

  let castCrew = movie.castCrew;

  if (role) {
    castCrew = movie.castCrew.filter((person: any) => person.role === role);
  }

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Movie cast and crew retrieved successfully",
    data: {
      movieTitle: movie.title,
      castCrew: castCrew,
    },
  });
});

// ===================== Movie Categories (for Admin UI) =====================

// Create movie category
const createMovieCategory = catchAsync(async (req: Request, res: Response) => {
  const { title, status } = req.body as any;
  const file = (req as any).file;
  const titleTrimmed = (title || "").trim();
  const statusNorm = (status || "active").toString().toLowerCase();

  const exists = await MovieCategory.findOne({
    title: titleTrimmed,
    isDeleted: false,
  });
  if (exists) {
    return sendResponse(res, {
      statusCode: httpStatus.BAD_REQUEST,
      success: false,
      message: "Category with this title already exists",
      data: null,
    });
  }

  if (!file) {
    return sendResponse(res, {
      statusCode: httpStatus.BAD_REQUEST,
      success: false,
      message: "Category image is required",
      data: null,
    });
  }

  const imageUrl = await uploadToCloudinary(file.buffer);

  let created;
  try {
    created = await MovieCategory.create({
      title: titleTrimmed,
      status: statusNorm,
      categoryImg: imageUrl,
    });
  } catch (error) {
    await removeFromCloudinary(imageUrl);
    throw error;
  }
  invalidateRefCache("MovieCategory");
  sendResponse(res, {
    statusCode: httpStatus.CREATED,
    success: true,
    message: "Movie category created successfully",
    data: created,
  });
});

// Get all movie categories
const getAllMovieCategories = catchAsync(
  async (req: Request, res: Response) => {
    const categories = await MovieCategory.find({ isDeleted: false })
      .sort({
        createdAt: -1,
      })
      .lean({ defaults: true });
    sendResponse(res, {
      statusCode: httpStatus.OK,
      success: true,
      message: "Movie categories retrieved successfully",
      data: categories,
    });
  },
);

// Get single movie category
const getMovieCategoryById = catchAsync(async (req: Request, res: Response) => {
  const { id } = req.params;
  if (rejectBadId(res, id, "category")) return;
  const category = await MovieCategory.findOne({
    _id: id,
    isDeleted: false,
  }).lean({ defaults: true });
  if (!category) {
    return sendResponse(res, {
      statusCode: httpStatus.NOT_FOUND,
      success: false,
      message: "Movie category not found",
      data: null,
    });
  }
  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Movie category retrieved successfully",
    data: category,
  });
});

// Update movie category
const updateMovieCategory = catchAsync(async (req: Request, res: Response) => {
  const { id } = req.params;
  if (rejectBadId(res, id, "category")) return;
  const { title, status } = req.body as any;
  const file = (req as any).file;

  const payload: any = {};
  if (title) {
    const titleTrimmed = title.trim();
    const exists = await MovieCategory.findOne({
      _id: { $ne: id },
      title: titleTrimmed,
      isDeleted: false,
    });
    if (exists) {
      return sendResponse(res, {
        statusCode: httpStatus.BAD_REQUEST,
        success: false,
        message: "Category with this title already exists",
        data: null,
      });
    }
    payload.title = titleTrimmed;
  }
  if (status) payload.status = status.toString().toLowerCase();
  const current = await MovieCategory.findOne({ _id: id, isDeleted: false });
  if (!current) {
    return sendResponse(res, {
      statusCode: httpStatus.NOT_FOUND,
      success: false,
      message: "Movie category not found",
      data: null,
    });
  }

  // Keep the old image unless a new file is uploaded
  if (file) payload.categoryImg = await uploadToCloudinary(file.buffer);

  const updated = await MovieCategory.findOneAndUpdate(
    { _id: id, isDeleted: false },
    payload,
    { new: true },
  );
  if (!updated) {
    await removeFromCloudinary(payload.categoryImg);
    return sendResponse(res, {
      statusCode: httpStatus.NOT_FOUND,
      success: false,
      message: "Movie category not found",
      data: null,
    });
  }

  // Delete the replaced image from Cloudinary
  if (file) await removeFromCloudinary(current.categoryImg);
  invalidateRefCache("MovieCategory");

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Movie category updated successfully",
    data: updated,
  });
});

// Delete movie category (soft)
const deleteMovieCategory = catchAsync(async (req: Request, res: Response) => {
  const { id } = req.params;
  if (rejectBadId(res, id, "category")) return;
  const deleted = await MovieCategory.findOneAndUpdate(
    { _id: id, isDeleted: false },
    { isDeleted: true },
    { new: true },
  );
  if (!deleted) {
    return sendResponse(res, {
      statusCode: httpStatus.NOT_FOUND,
      success: false,
      message: "Movie category not found",
      data: null,
    });
  }
  invalidateRefCache("MovieCategory");
  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Movie category deleted successfully",
    data: deleted,
  });
});

export const MovieController = {
  createMovie,
  getAllMovies,
  getMovieById,
  updateMovie,
  deleteMovie,
  addReview,
  getMovieReviews,
  getMoviesByGenre,
  getUpcomingMovies,
  getTopRatedMovies,
  getMovieCastCrew,
  // form dropdowns
  getMovieFormOptions,
  // categories
  uploadCategoryImg,
  createMovieCategory,
  getAllMovieCategories,
  getMovieCategoryById,
  updateMovieCategory,
  deleteMovieCategory,
};
