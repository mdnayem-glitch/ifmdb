"use strict";
var __awaiter = (this && this.__awaiter) || function (thisArg, _arguments, P, generator) {
    function adopt(value) { return value instanceof P ? value : new P(function (resolve) { resolve(value); }); }
    return new (P || (P = Promise))(function (resolve, reject) {
        function fulfilled(value) { try { step(generator.next(value)); } catch (e) { reject(e); } }
        function rejected(value) { try { step(generator["throw"](value)); } catch (e) { reject(e); } }
        function step(result) { result.done ? resolve(result.value) : adopt(result.value).then(fulfilled, rejected); }
        step((generator = generator.apply(thisArg, _arguments || [])).next());
    });
};
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.MovieController = void 0;
const mongoose_1 = __importDefault(require("mongoose"));
const multer_1 = __importDefault(require("multer"));
const cloudinary_1 = require("cloudinary");
const http_status_1 = __importDefault(require("http-status"));
const movies_model_1 = __importDefault(require("./movies.model"));
const catchAsync_1 = require("../../utils/catchAsync");
const sendResponse_1 = require("../../utils/sendResponse");
const movieCategory_model_1 = require("./movieCategory.model");
const vendor_block_util_1 = require("../vendor/vendor-block.util");
const subscription_util_1 = require("../vendor/subscription.util");
const refCache_1 = require("../../utils/refCache");
// ===================== Category image upload =====================
const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];
const CATEGORY_FOLDER = "moviemart/categories";
// Keep the file in memory, then send it to Cloudinary (nothing saved locally)
const categoryUpload = (0, multer_1.default)({
    storage: multer_1.default.memoryStorage(),
    limits: { fileSize: 2 * 1024 * 1024 }, // 2 MB
    fileFilter: (_req, file, cb) => {
        if (IMAGE_TYPES.includes(file.mimetype))
            return cb(null, true);
        cb(new Error("Only JPG, PNG, WEBP or GIF images are allowed"));
    },
}).single("categoryImg");
const uploadCategoryImg = (req, res, next) => {
    categoryUpload(req, res, (err) => {
        if (!err)
            return next();
        return (0, sendResponse_1.sendResponse)(res, {
            statusCode: http_status_1.default.BAD_REQUEST,
            success: false,
            message: err.code === "LIMIT_FILE_SIZE"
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
        cloudinary_1.v2.config({
            cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
            api_key: process.env.CLOUDINARY_API_KEY,
            api_secret: process.env.CLOUDINARY_API_SECRET,
            secure: true,
        });
        cloudinaryConfigured = true;
    }
    return cloudinary_1.v2;
};
const uploadToCloudinary = (buffer) => new Promise((resolve, reject) => {
    getCloudinary()
        .uploader.upload_stream({ folder: CATEGORY_FOLDER, resource_type: "image" }, (error, result) => {
        if (error || !result) {
            return reject(error || new Error("Image upload failed"));
        }
        resolve(result.secure_url);
    })
        .end(buffer);
});
// Best-effort delete; ignores URLs that are not our Cloudinary uploads
const removeFromCloudinary = (url) => __awaiter(void 0, void 0, void 0, function* () {
    if (!url || !url.includes("res.cloudinary.com"))
        return;
    const match = url.match(new RegExp(`(${CATEGORY_FOLDER}/[^/.]+)\\.\\w+$`));
    if (!match)
        return;
    try {
        yield getCloudinary().uploader.destroy(match[1]);
    }
    catch (error) {
        console.error("Cloudinary delete failed:", error);
    }
});
// ===================== Helpers =====================
const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const isId = (value) => typeof value === "string" && mongoose_1.default.isValidObjectId(value);
// Sends a 400 for a bad :id param. Returns true when the response was sent.
const rejectBadId = (res, id, label = "movie") => {
    if (isId(id))
        return false;
    (0, sendResponse_1.sendResponse)(res, {
        statusCode: http_status_1.default.BAD_REQUEST,
        success: false,
        message: `Invalid ${label} id`,
        data: null,
    });
    return true;
};
const toList = (value) => typeof value === "string"
    ? value
        .split(",")
        .map((s) => s.trim())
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
const POPULATE_SPECS = [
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
const cleanRefs = (doc) => {
    if (!doc || typeof doc !== "object")
        return doc;
    REF_FIELDS.forEach((k) => {
        const v = doc[k];
        if (v === "" || (typeof v === "string" && !mongoose_1.default.isValidObjectId(v))) {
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
        doc[k] = list.filter((v) => v && mongoose_1.default.isValidObjectId(v));
    });
    return doc;
};
// Populates plain (lean) documents after cleaning their reference fields using
// cached taxonomy/section maps (eliminates 5 redundant DB queries per list call).
const populateSafe = (docs) => __awaiter(void 0, void 0, void 0, function* () {
    const list = Array.isArray(docs) ? docs : docs ? [docs] : [];
    list.forEach(cleanRefs);
    if (list.length > 0)
        yield (0, refCache_1.populateWithRefCache)(list, POPULATE_SPECS);
    return docs;
});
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
const normalizeMoviePayload = (input) => {
    const data = Object.assign({}, input);
    // Old names -> new names (sectionDivider -> homeSection, sectionTitle -> homeSectionTitle)
    if (data.sectionDivider !== undefined) {
        if (data.homeSection === undefined)
            data.homeSection = data.sectionDivider;
        delete data.sectionDivider;
    }
    if (data.sectionTitle !== undefined) {
        if (data.homeSectionTitle === undefined)
            data.homeSectionTitle = data.sectionTitle;
        delete data.sectionTitle;
    }
    // Alias 'geners' -> 'genres'
    if (data.geners !== undefined) {
        if (!data.genres)
            data.genres = data.geners;
        delete data.geners;
    }
    // Array fields (accept "a,b,c" or array)
    ["genres", "languages", "formats"].forEach((k) => {
        if (data[k] === undefined)
            return;
        const list = toList(data[k]);
        if (!Array.isArray(list)) {
            data[k] = list;
            return;
        }
        // ignore case and extra spaces when removing duplicates
        const seen = new Map();
        list.forEach((item) => {
            const v = String(item !== null && item !== void 0 ? item : "").trim();
            if (v && !seen.has(v.toLowerCase()))
                seen.set(v.toLowerCase(), v);
        });
        data[k] = Array.from(seen.values());
    });
    // Number fields that might arrive as strings
    NUMBER_FIELDS.forEach((k) => {
        if (data[k] !== undefined && typeof data[k] === "string") {
            const n = Number(data[k]);
            if (!Number.isNaN(n))
                data[k] = n;
        }
    });
    // Single references: "" / invalid -> null, populated object -> its _id
    REF_FIELDS.forEach((k) => {
        if (data[k] === undefined)
            return;
        let v = data[k];
        if (v && typeof v === "object" && v._id)
            v = v._id;
        data[k] = v && mongoose_1.default.isValidObjectId(String(v)) ? String(v) : null;
    });
    // Empty schedule dates -> null
    DATE_FIELDS.forEach((k) => {
        if (data[k] === "")
            data[k] = null;
    });
    // Company mapping from UI
    const hasCompanyFields = LOOSE_COMPANY_FIELDS.some((k) => data[k] !== undefined);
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
        var _a;
        if (data[k] === undefined)
            return;
        const list = Array.isArray(data[k])
            ? data[k]
            : String((_a = data[k]) !== null && _a !== void 0 ? _a : "").split(",");
        const ids = list
            .map((v) => { var _a, _b; return String((_b = (_a = v === null || v === void 0 ? void 0 : v._id) !== null && _a !== void 0 ? _a : v) !== null && _b !== void 0 ? _b : "").trim(); })
            .filter((v) => mongoose_1.default.isValidObjectId(v));
        data[k] = Array.from(new Set(ids)); // remove duplicate ids
    });
    return data;
};
// Adds an extra clause to filter.$and without overwriting existing ones
const addAnd = (filter, clause) => {
    filter.$and = [...(filter.$and || []), clause];
};
// Filter for public (non admin / non vendor) listings:
// active + inside visibility schedule + not blocked / expired vendors.
// vendorId is null for admin-created movies, which $nin preserves.
const buildPublicFilter = () => __awaiter(void 0, void 0, void 0, function* () {
    const now = new Date();
    const filter = { isActive: true };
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
    const [blockedVendorIds, expiredFilmTradeIds] = yield Promise.all([
        (0, vendor_block_util_1.getBlockedVendorUserIds)(),
        (0, subscription_util_1.getExpiredFilmTradeVendorIds)(),
    ]);
    const hiddenIds = Array.from(new Set([
        ...blockedVendorIds.map(String),
        ...expiredFilmTradeIds.map(String),
    ]));
    if (hiddenIds.length > 0) {
        filter.vendorId = { $nin: hiddenIds };
    }
    return filter;
});
const buildMeta = (page, limit, total) => ({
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
const loadRefOptions = (modelName) => __awaiter(void 0, void 0, void 0, function* () {
    var _a;
    if (!mongoose_1.default.modelNames().includes(modelName))
        return [];
    const Model = mongoose_1.default.model(modelName);
    const filter = {};
    if (Model.schema.path("isDeleted"))
        filter.isDeleted = false;
    const statusPath = Model.schema.path("status");
    if ((_a = statusPath === null || statusPath === void 0 ? void 0 : statusPath.enumValues) === null || _a === void 0 ? void 0 : _a.includes("active"))
        filter.status = "active";
    const docs = yield Model.find(filter).sort({ createdAt: -1 }).lean();
    const options = docs.map((d) => {
        const key = LABEL_KEYS.find((k) => typeof d[k] === "string" && d[k].trim() !== "");
        return { value: String(d._id), label: key ? d[key] : String(d._id) };
    });
    // Show each title once, even if the collection has repeated records
    const seen = new Set();
    return options.filter((o) => {
        const name = o.label.trim().toLowerCase();
        if (seen.has(name))
            return false;
        seen.add(name);
        return true;
    });
});
const toOptions = (arr) => arr.map((v) => ({ value: v, label: v }));
// One call -> every dropdown needed on the Add / Edit Movie form
const getMovieFormOptions = (0, catchAsync_1.catchAsync)((_req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const [categories, homeSections, homeSectionTitles, popularGenres, popularLanguages,] = yield Promise.all([
        loadRefOptions(REF_MODEL_NAMES.categories),
        loadRefOptions(REF_MODEL_NAMES.homeSections),
        loadRefOptions(REF_MODEL_NAMES.homeSectionTitles),
        loadRefOptions(REF_MODEL_NAMES.popularGenres),
        loadRefOptions(REF_MODEL_NAMES.popularLanguages),
    ]);
    (0, sendResponse_1.sendResponse)(res, {
        statusCode: http_status_1.default.OK,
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
}));
// ===================== Movies =====================
// Create a new movie
const createMovie = (0, catchAsync_1.catchAsync)((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const user = req.user;
    const normalized = normalizeMoviePayload(req.body);
    // Never trust ownership / computed fields from the client
    delete normalized.reviews;
    delete normalized.averageRating;
    delete normalized.totalReviews;
    if (!user || user.role !== "admin")
        delete normalized.vendorId;
    // If user is a vendor, add vendorId to the movie and enforce an active
    // film_trade subscription — vendors cannot add movies once expired.
    if (user && user.role === "vendor") {
        const expiredIds = yield (0, subscription_util_1.getExpiredFilmTradeVendorIds)();
        if (expiredIds.some((id) => String(id) === String(user._id))) {
            return (0, sendResponse_1.sendResponse)(res, {
                statusCode: http_status_1.default.FORBIDDEN,
                success: false,
                message: "Your film trade subscription has expired. Please renew to add movies.",
                data: null,
            });
        }
        normalized.vendorId = user._id;
    }
    const newMovie = yield movies_model_1.default.create(normalized);
    const created = yield movies_model_1.default.findById(newMovie._id).lean();
    yield populateSafe(created);
    (0, sendResponse_1.sendResponse)(res, {
        statusCode: http_status_1.default.CREATED,
        success: true,
        message: "Movie created successfully",
        data: created,
    });
}));
// Get all movies with filtering, searching, and pagination
const getAllMovies = (0, catchAsync_1.catchAsync)((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const user = req.user;
    const { page = 1, limit = 10, search, genre, language, country, category, homeSection, homeSectionTitle, sectionType, homeBanner, tradeStatus, status, rating, releaseYear, minRating, maxRating, format, sortBy = "releaseDate", sortOrder = "desc", } = req.query;
    const pageNum = parseInt(page) || 1;
    const limitNum = parseInt(limit) || 10;
    const skip = (pageNum - 1) * limitNum;
    const isAdmin = !!user && user.role === "admin";
    const isVendor = !!user && user.role === "vendor";
    // Admin sees ALL movies (active + inactive)
    // Vendor sees only their own movies (all statuses)
    // Public sees only active + visible movies
    let filter;
    if (isAdmin) {
        filter = {};
    }
    else if (isVendor) {
        filter = { vendorId: user._id };
    }
    else {
        filter = yield buildPublicFilter();
    }
    if (search) {
        const safe = escapeRegex(search);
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
    if (genre)
        filter.genres = { $in: [genre] };
    if (language)
        filter.languages = { $in: [language] };
    if (country)
        filter.country = { $regex: escapeRegex(country), $options: "i" };
    // Reference filters are applied only when they are real ids
    if (isId(category))
        filter.category = category;
    if (isId(homeSection))
        filter.homeSection = homeSection;
    if (isId(homeSectionTitle))
        filter.homeSectionTitle = homeSectionTitle;
    // Movies saved before sectionType existed count as "vertical"
    if (sectionType === "vertical") {
        addAnd(filter, {
            $or: [{ sectionType: "vertical" }, { sectionType: { $exists: false } }],
        });
    }
    else if (sectionType === "horizontal") {
        filter.sectionType = "horizontal";
    }
    // Movies saved before homeBanner existed count as "not a banner"
    if (homeBanner === "true")
        filter.homeBanner = true;
    else if (homeBanner === "false")
        filter.homeBanner = { $ne: true };
    if (tradeStatus)
        filter.tradeStatus = tradeStatus;
    if (status)
        filter.status = status;
    if (rating)
        filter.rating = rating;
    if (format)
        filter.formats = { $in: [format] };
    // Release year filter
    if (releaseYear) {
        const year = parseInt(releaseYear);
        const startDate = new Date(year, 0, 1);
        const endDate = new Date(year + 1, 0, 1);
        filter.releaseDate = { $gte: startDate, $lt: endDate };
    }
    // Rating range filter
    if (minRating || maxRating) {
        filter.imdbRating = {};
        if (minRating)
            filter.imdbRating.$gte = parseFloat(minRating);
        if (maxRating)
            filter.imdbRating.$lte = parseFloat(maxRating);
    }
    // Sort options
    const sortOptions = {};
    sortOptions[sortBy] = sortOrder === "desc" ? -1 : 1;
    const [movies, total] = yield Promise.all([
        movies_model_1.default.find(filter).sort(sortOptions).skip(skip).limit(limitNum).lean(),
        movies_model_1.default.countDocuments(filter),
    ]);
    yield populateSafe(movies);
    (0, sendResponse_1.sendResponse)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Movies retrieved successfully",
        data: movies,
        meta: buildMeta(pageNum, limitNum, total),
    });
}));
// Get single movie by ID
const getMovieById = (0, catchAsync_1.catchAsync)((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const user = req.user;
    const { id } = req.params;
    if (rejectBadId(res, id))
        return;
    const movie = yield movies_model_1.default.findById(id).lean();
    const isAdminOrVendor = !!user && (user.role === "admin" || user.role === "vendor");
    if (!movie || (!isAdminOrVendor && !movie.isActive)) {
        return (0, sendResponse_1.sendResponse)(res, {
            statusCode: http_status_1.default.NOT_FOUND,
            success: false,
            message: "Movie not found",
            data: null,
        });
    }
    // Check visibility schedule for public access
    if (!isAdminOrVendor && movie.isScheduled) {
        const now = new Date();
        if (movie.visibleFrom && now < movie.visibleFrom) {
            return (0, sendResponse_1.sendResponse)(res, {
                statusCode: http_status_1.default.FORBIDDEN,
                success: false,
                message: `This movie will be visible from ${movie.visibleFrom.toLocaleString()}`,
                data: { visibleFrom: movie.visibleFrom },
            });
        }
        if (movie.visibleUntil && now > movie.visibleUntil) {
            return (0, sendResponse_1.sendResponse)(res, {
                statusCode: http_status_1.default.GONE,
                success: false,
                message: "This movie is no longer available",
                data: { expiredAt: movie.visibleUntil },
            });
        }
    }
    yield populateSafe(movie);
    (0, sendResponse_1.sendResponse)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Movie retrieved successfully",
        data: movie,
    });
}));
// Update movie
const updateMovie = (0, catchAsync_1.catchAsync)((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const user = req.user;
    const { id } = req.params;
    if (rejectBadId(res, id))
        return;
    const updateData = normalizeMoviePayload(req.body);
    // Computed fields are never set by the client
    delete updateData.reviews;
    delete updateData.averageRating;
    delete updateData.totalReviews;
    delete updateData._id;
    const existing = yield movies_model_1.default.findById(id).select("vendorId").lean();
    if (!existing) {
        return (0, sendResponse_1.sendResponse)(res, {
            statusCode: http_status_1.default.NOT_FOUND,
            success: false,
            message: "Movie not found",
            data: null,
        });
    }
    // Vendors can only edit their own movies and cannot change ownership
    if (user && user.role === "vendor") {
        if (String(existing.vendorId) !== String(user._id)) {
            return (0, sendResponse_1.sendResponse)(res, {
                statusCode: http_status_1.default.FORBIDDEN,
                success: false,
                message: "You can only update your own movies",
                data: null,
            });
        }
    }
    if (!user || user.role !== "admin")
        delete updateData.vendorId;
    const updatedMovie = yield movies_model_1.default.findByIdAndUpdate(id, updateData, {
        new: true,
        runValidators: true,
    }).lean();
    yield populateSafe(updatedMovie);
    (0, sendResponse_1.sendResponse)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Movie updated successfully",
        data: updatedMovie,
    });
}));
// Delete movie (hard delete)
const deleteMovie = (0, catchAsync_1.catchAsync)((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const user = req.user;
    const { id } = req.params;
    if (rejectBadId(res, id))
        return;
    const existing = yield movies_model_1.default.findById(id).select("vendorId").lean();
    if (!existing) {
        return (0, sendResponse_1.sendResponse)(res, {
            statusCode: http_status_1.default.NOT_FOUND,
            success: false,
            message: "Movie not found",
            data: null,
        });
    }
    if (user && user.role === "vendor") {
        if (String(existing.vendorId) !== String(user._id)) {
            return (0, sendResponse_1.sendResponse)(res, {
                statusCode: http_status_1.default.FORBIDDEN,
                success: false,
                message: "You can only delete your own movies",
                data: null,
            });
        }
    }
    const deletedMovie = yield movies_model_1.default.findByIdAndDelete(id);
    (0, sendResponse_1.sendResponse)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Movie deleted successfully",
        data: deletedMovie,
    });
}));
// Add review to movie
const addReview = (0, catchAsync_1.catchAsync)((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const { id } = req.params;
    if (rejectBadId(res, id))
        return;
    const reviewData = req.body;
    const movie = yield movies_model_1.default.findById(id);
    if (!movie) {
        return (0, sendResponse_1.sendResponse)(res, {
            statusCode: http_status_1.default.NOT_FOUND,
            success: false,
            message: "Movie not found",
            data: null,
        });
    }
    // Check if user already reviewed this movie
    const existingReview = movie.reviews.find((review) => review.userId.toString() === reviewData.userId);
    if (existingReview) {
        return (0, sendResponse_1.sendResponse)(res, {
            statusCode: http_status_1.default.BAD_REQUEST,
            success: false,
            message: "User has already reviewed this movie",
            data: null,
        });
    }
    movie.reviews.push(reviewData);
    yield movie.save(); // pre-save recalculates averageRating / totalReviews
    (0, sendResponse_1.sendResponse)(res, {
        statusCode: http_status_1.default.CREATED,
        success: true,
        message: "Review added successfully",
        data: movie,
    });
}));
// Get movie reviews
const getMovieReviews = (0, catchAsync_1.catchAsync)((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    var _a;
    const { id } = req.params;
    if (rejectBadId(res, id))
        return;
    const { page = 1, limit = 10, sortBy = "createdAt", sortOrder = "desc", } = req.query;
    const pageNum = parseInt(page) || 1;
    const limitNum = parseInt(limit) || 10;
    const skip = (pageNum - 1) * limitNum;
    const movie = yield movies_model_1.default.findById(id)
        .select("reviews averageRating totalReviews")
        .lean();
    if (!movie) {
        return (0, sendResponse_1.sendResponse)(res, {
            statusCode: http_status_1.default.NOT_FOUND,
            success: false,
            message: "Movie not found",
            data: null,
        });
    }
    const reviews = (_a = movie.reviews) !== null && _a !== void 0 ? _a : [];
    // Sort a copy of the reviews
    const sortedReviews = [...reviews].sort((a, b) => {
        const aValue = a[sortBy];
        const bValue = b[sortBy];
        if (sortOrder === "desc") {
            return bValue > aValue ? 1 : -1;
        }
        return aValue > bValue ? 1 : -1;
    });
    // Paginate reviews
    const paginatedReviews = sortedReviews.slice(skip, skip + limitNum);
    const total = reviews.length;
    (0, sendResponse_1.sendResponse)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Movie reviews retrieved successfully",
        data: paginatedReviews,
        meta: Object.assign(Object.assign({}, buildMeta(pageNum, limitNum, total)), { averageRating: movie.averageRating, totalReviews: movie.totalReviews }),
    });
}));
// Get movies by genre
const getMoviesByGenre = (0, catchAsync_1.catchAsync)((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const { genre } = req.params;
    const { page = 1, limit = 10 } = req.query;
    const pageNum = parseInt(page) || 1;
    const limitNum = parseInt(limit) || 10;
    const skip = (pageNum - 1) * limitNum;
    const filter = Object.assign(Object.assign({}, (yield buildPublicFilter())), { genres: { $in: [genre] }, status: "released" });
    const [movies, total] = yield Promise.all([
        movies_model_1.default.find(filter)
            .sort({ averageRating: -1, imdbRating: -1 })
            .skip(skip)
            .limit(limitNum)
            .lean(),
        movies_model_1.default.countDocuments(filter),
    ]);
    yield populateSafe(movies);
    (0, sendResponse_1.sendResponse)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: `${genre} movies retrieved successfully`,
        data: movies,
        meta: buildMeta(pageNum, limitNum, total),
    });
}));
// Get upcoming movies
const getUpcomingMovies = (0, catchAsync_1.catchAsync)((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const { page = 1, limit = 10 } = req.query;
    const pageNum = parseInt(page) || 1;
    const limitNum = parseInt(limit) || 10;
    const skip = (pageNum - 1) * limitNum;
    const filter = Object.assign(Object.assign({}, (yield buildPublicFilter())), { releaseDate: { $gte: new Date() }, status: "upcoming" });
    const [movies, total] = yield Promise.all([
        movies_model_1.default.find(filter)
            .sort({ releaseDate: 1 })
            .skip(skip)
            .limit(limitNum)
            .lean(),
        movies_model_1.default.countDocuments(filter),
    ]);
    yield populateSafe(movies);
    (0, sendResponse_1.sendResponse)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Upcoming movies retrieved successfully",
        data: movies,
        meta: buildMeta(pageNum, limitNum, total),
    });
}));
// Get top rated movies
const getTopRatedMovies = (0, catchAsync_1.catchAsync)((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const { page = 1, limit = 10 } = req.query;
    const pageNum = parseInt(page) || 1;
    const limitNum = parseInt(limit) || 10;
    const skip = (pageNum - 1) * limitNum;
    const filter = Object.assign(Object.assign({}, (yield buildPublicFilter())), { status: "released", averageRating: { $gte: 7 } });
    const [movies, total] = yield Promise.all([
        movies_model_1.default.find(filter)
            .sort({ averageRating: -1, imdbRating: -1 })
            .skip(skip)
            .limit(limitNum)
            .lean(),
        movies_model_1.default.countDocuments(filter),
    ]);
    yield populateSafe(movies);
    (0, sendResponse_1.sendResponse)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Top rated movies retrieved successfully",
        data: movies,
        meta: buildMeta(pageNum, limitNum, total),
    });
}));
// Get movie cast and crew
const getMovieCastCrew = (0, catchAsync_1.catchAsync)((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const { id } = req.params;
    if (rejectBadId(res, id))
        return;
    const { role } = req.query;
    const movie = yield movies_model_1.default.findById(id).select("castCrew title").lean();
    if (!movie) {
        return (0, sendResponse_1.sendResponse)(res, {
            statusCode: http_status_1.default.NOT_FOUND,
            success: false,
            message: "Movie not found",
            data: null,
        });
    }
    let castCrew = movie.castCrew;
    if (role) {
        castCrew = movie.castCrew.filter((person) => person.role === role);
    }
    (0, sendResponse_1.sendResponse)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Movie cast and crew retrieved successfully",
        data: {
            movieTitle: movie.title,
            castCrew: castCrew,
        },
    });
}));
// ===================== Movie Categories (for Admin UI) =====================
// Create movie category
const createMovieCategory = (0, catchAsync_1.catchAsync)((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const { title, status } = req.body;
    const file = req.file;
    const titleTrimmed = (title || "").trim();
    const statusNorm = (status || "active").toString().toLowerCase();
    const exists = yield movieCategory_model_1.MovieCategory.findOne({
        title: titleTrimmed,
        isDeleted: false,
    });
    if (exists) {
        return (0, sendResponse_1.sendResponse)(res, {
            statusCode: http_status_1.default.BAD_REQUEST,
            success: false,
            message: "Category with this title already exists",
            data: null,
        });
    }
    if (!file) {
        return (0, sendResponse_1.sendResponse)(res, {
            statusCode: http_status_1.default.BAD_REQUEST,
            success: false,
            message: "Category image is required",
            data: null,
        });
    }
    const imageUrl = yield uploadToCloudinary(file.buffer);
    let created;
    try {
        created = yield movieCategory_model_1.MovieCategory.create({
            title: titleTrimmed,
            status: statusNorm,
            categoryImg: imageUrl,
        });
    }
    catch (error) {
        yield removeFromCloudinary(imageUrl);
        throw error;
    }
    (0, refCache_1.invalidateRefCache)("MovieCategory");
    (0, sendResponse_1.sendResponse)(res, {
        statusCode: http_status_1.default.CREATED,
        success: true,
        message: "Movie category created successfully",
        data: created,
    });
}));
// Get all movie categories
const getAllMovieCategories = (0, catchAsync_1.catchAsync)((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const categories = yield movieCategory_model_1.MovieCategory.find({ isDeleted: false })
        .sort({
        createdAt: -1,
    })
        .lean({ defaults: true });
    (0, sendResponse_1.sendResponse)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Movie categories retrieved successfully",
        data: categories,
    });
}));
// Get single movie category
const getMovieCategoryById = (0, catchAsync_1.catchAsync)((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const { id } = req.params;
    if (rejectBadId(res, id, "category"))
        return;
    const category = yield movieCategory_model_1.MovieCategory.findOne({
        _id: id,
        isDeleted: false,
    }).lean({ defaults: true });
    if (!category) {
        return (0, sendResponse_1.sendResponse)(res, {
            statusCode: http_status_1.default.NOT_FOUND,
            success: false,
            message: "Movie category not found",
            data: null,
        });
    }
    (0, sendResponse_1.sendResponse)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Movie category retrieved successfully",
        data: category,
    });
}));
// Update movie category
const updateMovieCategory = (0, catchAsync_1.catchAsync)((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const { id } = req.params;
    if (rejectBadId(res, id, "category"))
        return;
    const { title, status } = req.body;
    const file = req.file;
    const payload = {};
    if (title) {
        const titleTrimmed = title.trim();
        const exists = yield movieCategory_model_1.MovieCategory.findOne({
            _id: { $ne: id },
            title: titleTrimmed,
            isDeleted: false,
        });
        if (exists) {
            return (0, sendResponse_1.sendResponse)(res, {
                statusCode: http_status_1.default.BAD_REQUEST,
                success: false,
                message: "Category with this title already exists",
                data: null,
            });
        }
        payload.title = titleTrimmed;
    }
    if (status)
        payload.status = status.toString().toLowerCase();
    const current = yield movieCategory_model_1.MovieCategory.findOne({ _id: id, isDeleted: false });
    if (!current) {
        return (0, sendResponse_1.sendResponse)(res, {
            statusCode: http_status_1.default.NOT_FOUND,
            success: false,
            message: "Movie category not found",
            data: null,
        });
    }
    // Keep the old image unless a new file is uploaded
    if (file)
        payload.categoryImg = yield uploadToCloudinary(file.buffer);
    const updated = yield movieCategory_model_1.MovieCategory.findOneAndUpdate({ _id: id, isDeleted: false }, payload, { new: true });
    if (!updated) {
        yield removeFromCloudinary(payload.categoryImg);
        return (0, sendResponse_1.sendResponse)(res, {
            statusCode: http_status_1.default.NOT_FOUND,
            success: false,
            message: "Movie category not found",
            data: null,
        });
    }
    // Delete the replaced image from Cloudinary
    if (file)
        yield removeFromCloudinary(current.categoryImg);
    (0, refCache_1.invalidateRefCache)("MovieCategory");
    (0, sendResponse_1.sendResponse)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Movie category updated successfully",
        data: updated,
    });
}));
// Delete movie category (soft)
const deleteMovieCategory = (0, catchAsync_1.catchAsync)((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const { id } = req.params;
    if (rejectBadId(res, id, "category"))
        return;
    const deleted = yield movieCategory_model_1.MovieCategory.findOneAndUpdate({ _id: id, isDeleted: false }, { isDeleted: true }, { new: true });
    if (!deleted) {
        return (0, sendResponse_1.sendResponse)(res, {
            statusCode: http_status_1.default.NOT_FOUND,
            success: false,
            message: "Movie category not found",
            data: null,
        });
    }
    (0, refCache_1.invalidateRefCache)("MovieCategory");
    (0, sendResponse_1.sendResponse)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Movie category deleted successfully",
        data: deleted,
    });
}));
exports.MovieController = {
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
