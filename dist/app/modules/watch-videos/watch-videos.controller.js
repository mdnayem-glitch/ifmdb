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
exports.WatchVideoController = void 0;
const http_status_1 = __importDefault(require("http-status"));
const mongoose_1 = __importDefault(require("mongoose"));
const crypto_1 = __importDefault(require("crypto"));
const jsonwebtoken_1 = __importDefault(require("jsonwebtoken"));
const catchAsync_1 = require("../../utils/catchAsync");
const sendResponse_1 = require("../../utils/sendResponse");
const watch_videos_model_1 = require("./watch-videos.model");
const notifications_service_1 = __importDefault(require("../notifications/notifications.service"));
const vendor_block_util_1 = require("../vendor/vendor-block.util");
const videoExpiryScheduler_1 = __importDefault(require("../../schedulers/videoExpiryScheduler"));
const cloudflare_stream_controller_1 = require("../cloudflare-stream/cloudflare-stream.controller");
const refCache_1 = require("../../utils/refCache");
// ==================== HOME FIELD HELPERS ====================
// Populate config for home page / listing references.
// "model" must match mongoose.model("<name>") (same as the movies controller).
const HOME_POPULATE = [
    { path: "homeSection", model: "SectionDivider" },
    { path: "homeSectionTitle", model: "SectionTitle" },
    { path: "PopularGenres", model: "PopularGeners", select: "title img" },
    { path: "PopularLanguages", model: "PopularLanguage", select: "title img" },
];
const HOME_POPULATE_SPECS = [
    { path: "homeSection", model: "SectionDivider" },
    { path: "homeSectionTitle", model: "SectionTitle" },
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
];
const HOME_AND_CATEGORY_SPECS = [
    { path: "categoryId", model: "WatchVideoCategory", select: "name" },
    ...HOME_POPULATE_SPECS,
];
// Clean incoming home fields: '' -> null for single refs, drop empty ids in arrays
const normalizeHomeFields = (data) => {
    for (const key of ["homeSection", "homeSectionTitle"]) {
        if (key in data) {
            let v = data[key];
            if (v && typeof v === "object" && v._id)
                v = v._id;
            data[key] = v && mongoose_1.default.isValidObjectId(String(v)) ? String(v) : null;
        }
    }
    for (const key of ["PopularGenres", "PopularLanguages"]) {
        if (key in data) {
            const list = Array.isArray(data[key]) ? data[key] : [];
            const ids = list
                .map((v) => { var _a, _b; return String((_b = (_a = v === null || v === void 0 ? void 0 : v._id) !== null && _a !== void 0 ? _a : v) !== null && _b !== void 0 ? _b : "").trim(); })
                .filter((v) => mongoose_1.default.isValidObjectId(v));
            data[key] = Array.from(new Set(ids));
        }
    }
    if ("sectionType" in data && !data.sectionType) {
        delete data.sectionType;
    }
    if ("order" in data) {
        if (data.order === null || data.order === undefined || data.order === "") {
            delete data.order;
        }
        else {
            data.order = Number(data.order);
        }
    }
    if ("homeBanner" in data && data.homeBanner !== undefined) {
        data.homeBanner = data.homeBanner === true || data.homeBanner === "true";
    }
    return data;
};
// ==================== FORM DROPDOWN OPTIONS ====================
// Model names must match mongoose.model("<name>")
const REF_MODEL_NAMES = {
    homeSections: "SectionDivider",
    homeSectionTitles: "SectionTitle",
    popularGenres: "PopularGeners",
    popularLanguages: "PopularLanguage",
};
// First non-empty string field found on the document is used as the label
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
    // Show each title once
    const seen = new Set();
    return options.filter((o) => {
        const name = o.label.trim().toLowerCase();
        if (seen.has(name))
            return false;
        seen.add(name);
        return true;
    });
});
// One call -> every home/listing dropdown needed on the Add / Edit video form
const getWatchVideoFormOptions = (0, catchAsync_1.catchAsync)((_req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const [homeSection, homeSectionTitle, PopularGenres, PopularLanguages] = yield Promise.all([
        loadRefOptions(REF_MODEL_NAMES.homeSections),
        loadRefOptions(REF_MODEL_NAMES.homeSectionTitles),
        loadRefOptions(REF_MODEL_NAMES.popularGenres),
        loadRefOptions(REF_MODEL_NAMES.popularLanguages),
    ]);
    return (0, sendResponse_1.sendResponse)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Watch video form options retrieved successfully",
        data: {
            homeSection,
            homeSectionTitle,
            PopularGenres,
            PopularLanguages,
            sectionType: [
                { value: "vertical", label: "vertical" },
                { value: "horizontal", label: "horizontal" },
            ],
        },
    });
}));
// ==================== DEEP LINK REDIRECT ====================
/**
 * Handle deep link redirects for mobile app
 * Redirects users to appropriate platform (Play Store/App Store) or web fallback
 */
const handleDeepLinkRedirect = (0, catchAsync_1.catchAsync)((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const { id: videoId } = req.query;
    const userAgent = req.headers["user-agent"] || "";
    if (!videoId) {
        return res.redirect("/");
    }
    // Detect platform
    const isAndroid = /android/i.test(userAgent);
    const isIOS = /iphone|ipad|ipod/i.test(userAgent);
    // Check if video exists
    const video = yield watch_videos_model_1.WatchVideo.findById(videoId);
    if (!video) {
        return res.redirect("/");
    }
    // For mobile platforms, redirect to smart redirect page
    if (isAndroid || isIOS) {
        return res.redirect(`/watch-movie-deatils/redirect?id=${videoId}`);
    }
    // For desktop/web, show video directly
    return res.redirect(`/watch-movie-deatils?id=${videoId}`);
}));
// ==================== CHANNEL CONTROLLERS ====================
// Create Channel
const createChannel = (0, catchAsync_1.catchAsync)((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const user = req.user;
    const channelData = req.body;
    const existingChannel = yield watch_videos_model_1.Channel.findOne({ name: channelData.name });
    if (existingChannel) {
        return (0, sendResponse_1.sendResponse)(res, {
            statusCode: http_status_1.default.BAD_REQUEST,
            success: false,
            message: "Channel name already exists",
            data: null,
        });
    }
    if (!user) {
        return (0, sendResponse_1.sendResponse)(res, {
            statusCode: http_status_1.default.UNAUTHORIZED,
            success: false,
            message: "Unauthorized",
            data: null,
        });
    }
    const payload = Object.assign({}, channelData);
    // Prevent spoofing ownership from client
    payload.ownerId = user._id;
    payload.ownerType = user.role === "admin" ? "admin" : "vendor";
    // Vendors cannot self-verify channels
    if (user.role === "vendor") {
        payload.isVerified = false;
    }
    const newChannel = yield watch_videos_model_1.Channel.create(payload);
    return (0, sendResponse_1.sendResponse)(res, {
        statusCode: http_status_1.default.CREATED,
        success: true,
        message: "Channel created successfully",
        data: newChannel,
    });
}));
// Get All Channels
const getAllChannels = (0, catchAsync_1.catchAsync)((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const user = req.user;
    const { page = 1, limit = 10, search, isActive, isVerified, sortBy = "subscriberCount", sortOrder = "desc", } = req.query;
    const query = {};
    // Vendor sees only their own channels; admin sees all channels
    if (user && user.role === "vendor") {
        query.ownerId = user._id;
    }
    if (search) {
        query.$text = { $search: search };
    }
    if (isActive !== undefined) {
        query.isActive = isActive === "true";
    }
    if (isVerified !== undefined) {
        query.isVerified = isVerified === "true";
    }
    const sortOptions = {};
    sortOptions[sortBy] = sortOrder === "desc" ? -1 : 1;
    const skip = (Number(page) - 1) * Number(limit);
    const [channels, total] = yield Promise.all([
        watch_videos_model_1.Channel.find(query)
            .populate("ownerId", "name email")
            .sort(sortOptions)
            .skip(skip)
            .limit(Number(limit))
            .lean({ defaults: true }),
        watch_videos_model_1.Channel.countDocuments(query),
    ]);
    return (0, sendResponse_1.sendResponse)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Channels retrieved successfully",
        data: channels,
        meta: {
            page: Number(page),
            limit: Number(limit),
            total,
            totalPages: Math.ceil(total / Number(limit)),
        },
    });
}));
// Get Channel by ID
const getChannelById = (0, catchAsync_1.catchAsync)((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const user = req.user;
    const { id } = req.params;
    const channel = yield watch_videos_model_1.Channel.findById(id).populate("ownerId", "name email");
    if (!channel) {
        return (0, sendResponse_1.sendResponse)(res, {
            statusCode: http_status_1.default.NOT_FOUND,
            success: false,
            message: "Channel not found",
            data: null,
        });
    }
    // Vendors can only access their own channel
    if (user &&
        user.role === "vendor" &&
        channel.ownerId &&
        channel.ownerId.toString() !== user._id.toString()) {
        return (0, sendResponse_1.sendResponse)(res, {
            statusCode: http_status_1.default.FORBIDDEN,
            success: false,
            message: "You are not allowed to access this channel",
            data: null,
        });
    }
    return (0, sendResponse_1.sendResponse)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Channel retrieved successfully",
        data: channel,
    });
}));
// Update Channel
const updateChannel = (0, catchAsync_1.catchAsync)((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const user = req.user;
    const { id } = req.params;
    const updateData = req.body;
    if (!user) {
        return (0, sendResponse_1.sendResponse)(res, {
            statusCode: http_status_1.default.UNAUTHORIZED,
            success: false,
            message: "Unauthorized",
            data: null,
        });
    }
    const existing = yield watch_videos_model_1.Channel.findById(id);
    if (!existing) {
        return (0, sendResponse_1.sendResponse)(res, {
            statusCode: http_status_1.default.NOT_FOUND,
            success: false,
            message: "Channel not found",
            data: null,
        });
    }
    // Vendors can only update their own channels
    if (user.role === "vendor" &&
        existing.ownerId.toString() !== user._id.toString()) {
        return (0, sendResponse_1.sendResponse)(res, {
            statusCode: http_status_1.default.FORBIDDEN,
            success: false,
            message: "You are not allowed to update this channel",
            data: null,
        });
    }
    // Prevent ownership changes
    delete updateData.ownerId;
    delete updateData.ownerType;
    // Vendors cannot set verified
    if (user.role === "vendor") {
        delete updateData.isVerified;
    }
    const channel = yield watch_videos_model_1.Channel.findByIdAndUpdate(id, updateData, {
        new: true,
    });
    if (!channel) {
        return (0, sendResponse_1.sendResponse)(res, {
            statusCode: http_status_1.default.NOT_FOUND,
            success: false,
            message: "Channel not found",
            data: null,
        });
    }
    return (0, sendResponse_1.sendResponse)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Channel updated successfully",
        data: channel,
    });
}));
// Delete Channel
const deleteChannel = (0, catchAsync_1.catchAsync)((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const user = req.user;
    const { id } = req.params;
    if (!user) {
        return (0, sendResponse_1.sendResponse)(res, {
            statusCode: http_status_1.default.UNAUTHORIZED,
            success: false,
            message: "Unauthorized",
            data: null,
        });
    }
    const existing = yield watch_videos_model_1.Channel.findById(id);
    if (!existing) {
        return (0, sendResponse_1.sendResponse)(res, {
            statusCode: http_status_1.default.NOT_FOUND,
            success: false,
            message: "Channel not found",
            data: null,
        });
    }
    // Vendors can only delete their own channels
    if (user.role === "vendor" &&
        existing.ownerId.toString() !== user._id.toString()) {
        return (0, sendResponse_1.sendResponse)(res, {
            statusCode: http_status_1.default.FORBIDDEN,
            success: false,
            message: "You are not allowed to delete this channel",
            data: null,
        });
    }
    const channel = yield watch_videos_model_1.Channel.findByIdAndDelete(id);
    if (!channel) {
        return (0, sendResponse_1.sendResponse)(res, {
            statusCode: http_status_1.default.NOT_FOUND,
            success: false,
            message: "Channel not found",
            data: null,
        });
    }
    return (0, sendResponse_1.sendResponse)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Channel deleted successfully",
        data: channel,
    });
}));
// Subscribe to Channel
const subscribeToChannel = (0, catchAsync_1.catchAsync)((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const user = req.user;
    const { channelId } = req.params;
    if (!user) {
        return (0, sendResponse_1.sendResponse)(res, {
            statusCode: http_status_1.default.UNAUTHORIZED,
            success: false,
            message: "Unauthorized",
            data: null,
        });
    }
    const userId = user._id;
    const channel = yield watch_videos_model_1.Channel.findById(channelId);
    if (!channel || !channel.isActive) {
        return (0, sendResponse_1.sendResponse)(res, {
            statusCode: http_status_1.default.NOT_FOUND,
            success: false,
            message: "Channel not found",
            data: null,
        });
    }
    const existingSubscription = yield watch_videos_model_1.ChannelSubscription.findOne({
        channelId,
        userId,
    });
    if (existingSubscription) {
        return (0, sendResponse_1.sendResponse)(res, {
            statusCode: http_status_1.default.BAD_REQUEST,
            success: false,
            message: "Already subscribed to this channel",
            data: null,
        });
    }
    const subscription = yield watch_videos_model_1.ChannelSubscription.create({
        channelId,
        userId,
        isNotificationEnabled: true,
    });
    yield watch_videos_model_1.Channel.findByIdAndUpdate(channelId, { $inc: { subscriberCount: 1 } });
    return (0, sendResponse_1.sendResponse)(res, {
        statusCode: http_status_1.default.CREATED,
        success: true,
        message: "Subscribed successfully",
        data: subscription,
    });
}));
// Unsubscribe from Channel
const unsubscribeFromChannel = (0, catchAsync_1.catchAsync)((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const user = req.user;
    const { channelId } = req.params;
    if (!user) {
        return (0, sendResponse_1.sendResponse)(res, {
            statusCode: http_status_1.default.UNAUTHORIZED,
            success: false,
            message: "Unauthorized",
            data: null,
        });
    }
    const userId = user._id;
    const subscription = yield watch_videos_model_1.ChannelSubscription.findOneAndDelete({
        channelId,
        userId,
    });
    if (!subscription) {
        return (0, sendResponse_1.sendResponse)(res, {
            statusCode: http_status_1.default.NOT_FOUND,
            success: false,
            message: "Subscription not found",
            data: null,
        });
    }
    yield watch_videos_model_1.Channel.findByIdAndUpdate(channelId, {
        $inc: { subscriberCount: -1 },
    });
    return (0, sendResponse_1.sendResponse)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Unsubscribed successfully",
        data: null,
    });
}));
// Toggle Notification for Subscription
const toggleNotification = (0, catchAsync_1.catchAsync)((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const user = req.user;
    const { channelId } = req.params;
    const { isNotificationEnabled } = req.body;
    if (!user) {
        return (0, sendResponse_1.sendResponse)(res, {
            statusCode: http_status_1.default.UNAUTHORIZED,
            success: false,
            message: "Unauthorized",
            data: null,
        });
    }
    const userId = user._id;
    const subscription = yield watch_videos_model_1.ChannelSubscription.findOneAndUpdate({ channelId, userId }, { isNotificationEnabled }, { new: true });
    if (!subscription) {
        return (0, sendResponse_1.sendResponse)(res, {
            statusCode: http_status_1.default.NOT_FOUND,
            success: false,
            message: "Subscription not found",
            data: null,
        });
    }
    return (0, sendResponse_1.sendResponse)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: `Notifications ${isNotificationEnabled ? "enabled" : "disabled"} successfully`,
        data: subscription,
    });
}));
// Check Subscription Status
const checkSubscription = (0, catchAsync_1.catchAsync)((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const user = req.user;
    const { channelId } = req.params;
    if (!user) {
        return (0, sendResponse_1.sendResponse)(res, {
            statusCode: http_status_1.default.UNAUTHORIZED,
            success: false,
            message: "Unauthorized",
            data: null,
        });
    }
    const userId = user._id;
    const subscription = yield watch_videos_model_1.ChannelSubscription.findOne({ channelId, userId });
    return (0, sendResponse_1.sendResponse)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Subscription status retrieved",
        data: {
            isSubscribed: !!subscription,
            isNotificationEnabled: (subscription === null || subscription === void 0 ? void 0 : subscription.isNotificationEnabled) || false,
        },
    });
}));
// Get User's Subscribed Channels
const getUserSubscriptions = (0, catchAsync_1.catchAsync)((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const user = req.user;
    if (!user) {
        return (0, sendResponse_1.sendResponse)(res, {
            statusCode: http_status_1.default.UNAUTHORIZED,
            success: false,
            message: "Unauthorized",
            data: null,
        });
    }
    const userId = user._id;
    const subscriptions = yield watch_videos_model_1.ChannelSubscription.find({ userId })
        .populate("channelId")
        .sort({ createdAt: -1 });
    return (0, sendResponse_1.sendResponse)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "User subscriptions retrieved",
        data: subscriptions.map((sub) => sub.channelId),
    });
}));
// ==================== WATCH VIDEO CONTROLLERS ====================
// Create Watch Video
const createWatchVideo = (0, catchAsync_1.catchAsync)((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const videoData = normalizeHomeFields(Object.assign({}, req.body));
    // Verify channel exists
    const channel = yield watch_videos_model_1.Channel.findById(videoData.channelId);
    if (!channel || !channel.isActive) {
        return (0, sendResponse_1.sendResponse)(res, {
            statusCode: http_status_1.default.NOT_FOUND,
            success: false,
            message: "Channel not found",
            data: null,
        });
    }
    // Calculate total episodes for series
    if (videoData.videoType === "series" && videoData.seasons) {
        videoData.totalEpisodes = videoData.seasons.reduce((total, season) => { var _a; return total + (((_a = season.episodes) === null || _a === void 0 ? void 0 : _a.length) || 0); }, 0);
    }
    const newVideo = yield watch_videos_model_1.WatchVideo.create(videoData);
    // Populate home references so the response contains full objects
    yield newVideo.populate(HOME_POPULATE);
    // Auto-trigger Cloudflare MP4 download generation so the download URL is ready for users.
    // Extract UID from stored field or from the iframe videoUrl.
    const cfUid = videoData.cloudflareVideoUid ||
        (() => {
            const m = (videoData.videoUrl || "").match(/cloudflarestream\.com\/([a-f0-9]+)\//i);
            return m ? m[1] : "";
        })();
    if (cfUid) {
        // Fire-and-forget — don't await so video creation isn't delayed
        (0, cloudflare_stream_controller_1.triggerCloudflareDownload)(cfUid).catch(() => { });
    }
    // Notify channel subscribers about the new video
    try {
        yield notifications_service_1.default.notifyChannelSubscribers({
            channelId: channel._id,
            channelName: channel.name,
            videoId: newVideo._id,
            videoTitle: newVideo.title,
            thumbnailUrl: newVideo.thumbnailUrl,
        });
    }
    catch (notifError) {
        console.error("Error sending notifications:", notifError);
        // Don't fail the video creation if notifications fail
    }
    return (0, sendResponse_1.sendResponse)(res, {
        statusCode: http_status_1.default.CREATED,
        success: true,
        message: "Video created successfully",
        data: newVideo,
    });
}));
// Get All Watch Videos
const getAllWatchVideos = (0, catchAsync_1.catchAsync)((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const user = req.user;
    const { page = 1, limit = 10, search, category, categoryId, channelId, videoType, genre, language, status, isFree, isFeatured, minPrice, maxPrice, sortBy = "createdAt", sortOrder = "desc", uploadedBy, 
    // Home page / listing filters
    homeSection, homeSectionTitle, popularGenre, popularLanguage, sectionType, homeBanner, } = req.query;
    const isAdmin = user && user.role === "admin";
    const isVendor = user && user.role === "vendor";
    const isAdminOrVendor = isAdmin || isVendor;
    // Admin sees ALL videos (active + inactive), vendor sees only their own channel's videos (all statuses), public sees only active
    const query = isAdmin ? {} : { isActive: true };
    // Vendor sees only videos belonging to their channels (all statuses, active + inactive)
    if (isVendor) {
        const vendorChannelIds = yield watch_videos_model_1.Channel.find({ ownerId: user._id }).distinct("_id");
        query.channelId = { $in: vendorChannelIds };
        delete query.isActive;
    }
    // Visibility schedule filter - only for non-admin/vendor panel requests
    if (!isAdminOrVendor) {
        const now = new Date();
        query.$or = [
            { isScheduled: { $ne: true } },
            {
                isScheduled: true,
                $and: [
                    { $or: [{ visibleFrom: null }, { visibleFrom: { $lte: now } }] },
                    { $or: [{ visibleUntil: null }, { visibleUntil: { $gt: now } }] },
                ],
            },
        ];
    }
    if (search) {
        query.$text = { $search: search };
    }
    if (category)
        query.category = category;
    if (categoryId)
        query.categoryId = categoryId;
    if (channelId)
        query.channelId = channelId;
    if (videoType)
        query.videoType = videoType;
    if (genre)
        query.genres = { $in: [genre] };
    if (language)
        query.languages = { $in: [language] };
    if (status)
        query.status = status;
    if (isFree !== undefined)
        query.isFree = isFree === "true";
    if (isFeatured !== undefined)
        query.isFeatured = isFeatured === "true";
    if (uploadedBy && (!user || user.role !== "vendor"))
        query.uploadedBy = uploadedBy;
    // Home page / listing filters (reference filters only when they are real ids)
    if (typeof homeSection === "string" && mongoose_1.default.isValidObjectId(homeSection))
        query.homeSection = homeSection;
    if (typeof homeSectionTitle === "string" &&
        mongoose_1.default.isValidObjectId(homeSectionTitle))
        query.homeSectionTitle = homeSectionTitle;
    if (typeof popularGenre === "string" &&
        mongoose_1.default.isValidObjectId(popularGenre))
        query.PopularGenres = { $in: [popularGenre] };
    if (typeof popularLanguage === "string" &&
        mongoose_1.default.isValidObjectId(popularLanguage))
        query.PopularLanguages = { $in: [popularLanguage] };
    if (sectionType)
        query.sectionType = sectionType;
    if (homeBanner !== undefined)
        query.homeBanner = homeBanner === "true";
    // Hide videos uploaded by blocked vendors (public only). Admin-uploaded videos
    // (uploadedByType === 'admin') pass through because their uploader is not in
    // the blocked list. We apply this AFTER the explicit `uploadedBy` filter so
    // requests asking for a specific (blocked) uploader also get no results.
    if (!isAdminOrVendor) {
        const blockedVendorIds = yield (0, vendor_block_util_1.getBlockedVendorUserIds)();
        if (blockedVendorIds.length > 0) {
            if (query.uploadedBy && typeof query.uploadedBy === "string") {
                // Requested a specific uploader — if blocked, force empty result set.
                if (blockedVendorIds.some((bid) => String(bid) === String(query.uploadedBy))) {
                    query._id = null;
                }
            }
            else {
                query.uploadedBy = { $nin: blockedVendorIds };
            }
        }
    }
    if (minPrice || maxPrice) {
        query.defaultPrice = {};
        if (minPrice)
            query.defaultPrice.$gte = Number(minPrice);
        if (maxPrice)
            query.defaultPrice.$lte = Number(maxPrice);
    }
    const sortOptions = {};
    sortOptions[sortBy] = sortOrder === "desc" ? -1 : 1;
    const skip = (Number(page) - 1) * Number(limit);
    const videoQuery = watch_videos_model_1.WatchVideo.find(query)
        .populate("channelId", "name logoUrl isVerified")
        .sort(sortOptions)
        .skip(skip)
        .limit(Number(limit));
    if (!isAdminOrVendor) {
        videoQuery.select("-videoUrl -cloudflareVideoUid -cloudflareTrailerUid");
    }
    const [videos, total] = yield Promise.all([
        videoQuery.lean({ defaults: true }),
        watch_videos_model_1.WatchVideo.countDocuments(query),
    ]);
    yield (0, refCache_1.populateWithRefCache)(videos, HOME_AND_CATEGORY_SPECS);
    // Strip sensitive video URLs from list response for public users
    const responseVideos = isAdminOrVendor
        ? videos
        : videos.map((v) => {
            delete v.videoUrl;
            delete v.cloudflareVideoUid;
            delete v.cloudflareTrailerUid;
            return v;
        });
    return (0, sendResponse_1.sendResponse)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Videos retrieved successfully",
        data: responseVideos,
        meta: {
            page: Number(page),
            limit: Number(limit),
            total,
            totalPages: Math.ceil(total / Number(limit)),
        },
    });
}));
// Get Watch Video by ID
const getWatchVideoById = (0, catchAsync_1.catchAsync)((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    var _a, _b;
    const { id } = req.params;
    const { countryCode } = req.query;
    const user = req.user;
    const isAdminOrVendor = user && (user.role === "admin" || user.role === "vendor");
    // Handle userId - filter out 'null', 'undefined', or empty strings
    const userId = req.query.userId &&
        req.query.userId !== "null" &&
        req.query.userId !== "undefined"
        ? req.query.userId
        : (user === null || user === void 0 ? void 0 : user._id) || null;
    const video = yield watch_videos_model_1.WatchVideo.findById(id)
        .populate("channelId", "name logoUrl bannerUrl isVerified subscriberCount description")
        .lean({ defaults: true });
    if (!video || (!isAdminOrVendor && !video.isActive)) {
        return (0, sendResponse_1.sendResponse)(res, {
            statusCode: http_status_1.default.NOT_FOUND,
            success: false,
            message: "Video not found",
            data: null,
        });
    }
    yield (0, refCache_1.populateWithRefCache)(video, HOME_AND_CATEGORY_SPECS);
    // Check visibility schedule for public access
    const videoData = video;
    if (videoData.isScheduled) {
        const now = new Date();
        const visibleFrom = videoData.visibleFrom
            ? new Date(videoData.visibleFrom)
            : null;
        const visibleUntil = videoData.visibleUntil
            ? new Date(videoData.visibleUntil)
            : null;
        // Check if video is not yet visible
        if (visibleFrom && now < visibleFrom) {
            return (0, sendResponse_1.sendResponse)(res, {
                statusCode: http_status_1.default.FORBIDDEN,
                success: false,
                message: `This video will be available from ${visibleFrom.toLocaleDateString()}`,
                data: { availableFrom: visibleFrom },
            });
        }
        // Check if video has expired
        if (visibleUntil && now > visibleUntil) {
            return (0, sendResponse_1.sendResponse)(res, {
                statusCode: http_status_1.default.GONE,
                success: false,
                message: "This video is no longer available",
                data: { expiredAt: visibleUntil },
            });
        }
    }
    // Get price based on country
    let price = video.defaultPrice;
    let currency = "INR";
    if (countryCode && video.countryPricing && video.countryPricing.length > 0) {
        const countryPrice = video.countryPricing.find((cp) => cp.countryCode === countryCode && cp.isActive);
        if (countryPrice) {
            price = countryPrice.price;
            currency = countryPrice.currency;
        }
    }
    // Check if user has purchased / subscribed (in parallel)
    let hasPurchased = false;
    let isSubscribed = false;
    const channelIdRef = (_b = (_a = video.channelId) === null || _a === void 0 ? void 0 : _a._id) !== null && _b !== void 0 ? _b : video.channelId;
    if (userId) {
        const [purchase, subscription] = yield Promise.all([
            watch_videos_model_1.VideoPurchase.findOne({
                userId,
                videoId: id,
                paymentStatus: "completed",
                $or: [{ expiresAt: null }, { expiresAt: { $gt: new Date() } }],
            })
                .select("_id")
                .lean(),
            channelIdRef
                ? watch_videos_model_1.ChannelSubscription.findOne({
                    userId,
                    channelId: channelIdRef,
                })
                    .select("_id")
                    .lean()
                : Promise.resolve(null),
        ]);
        hasPurchased = !!purchase;
        isSubscribed = !!subscription;
    }
    // Increment view counts asynchronously so we never block the API response
    // (response payload already uses the pre-increment snapshot)
    void Promise.all([
        watch_videos_model_1.WatchVideo.updateOne({ _id: id }, { $inc: { viewCount: 1 } }),
        channelIdRef
            ? watch_videos_model_1.Channel.updateOne({ _id: channelIdRef }, { $inc: { totalViews: 1 } })
            : Promise.resolve(),
    ]).catch(() => { });
    // SECURITY: Hide video URLs for paid content that user hasn't purchased
    // Users must use the /stream endpoint to get secure, time-limited URLs
    // Admin and vendor users always get full video URLs (needed for edit/manage)
    const videoObj = video;
    const canWatch = video.isFree || hasPurchased;
    // Build Cloudflare download URL for users who can watch
    const cloudflareCustomerCode = process.env.CLOUDFLARE_STREAM_CUSTOMER_CODE;
    let downloadUrl = null;
    // Resolve the Cloudflare UID — prefer stored field, fall back to extracting from videoUrl
    let resolvedCloudflareUid = videoObj.cloudflareVideoUid || null;
    if (!resolvedCloudflareUid && videoObj.videoUrl) {
        // videoUrl format: https://customer-<code>.cloudflarestream.com/<uid>/iframe
        const cfMatch = videoObj.videoUrl.match(/cloudflarestream\.com\/([a-f0-9]+)\//i);
        if (cfMatch) {
            resolvedCloudflareUid = cfMatch[1];
        }
    }
    if ((canWatch || isAdminOrVendor) &&
        resolvedCloudflareUid &&
        cloudflareCustomerCode) {
        downloadUrl = `https://customer-${cloudflareCustomerCode}.cloudflarestream.com/${resolvedCloudflareUid}/downloads/default.mp4`;
    }
    // Build per-episode downloadUrls for series (only when user can watch or is admin/vendor)
    if (videoObj.seasons &&
        (canWatch || isAdminOrVendor) &&
        cloudflareCustomerCode) {
        videoObj.seasons = videoObj.seasons.map((season) => {
            var _a;
            return (Object.assign(Object.assign({}, season), { episodes: (_a = season.episodes) === null || _a === void 0 ? void 0 : _a.map((ep) => {
                    let epUid = ep.cloudflareVideoUid || null;
                    if (!epUid && ep.videoUrl) {
                        const epMatch = ep.videoUrl.match(/cloudflarestream\.com\/([a-f0-9]+)\//i);
                        if (epMatch)
                            epUid = epMatch[1];
                    }
                    return Object.assign(Object.assign({}, ep), { downloadUrl: epUid
                            ? `https://customer-${cloudflareCustomerCode}.cloudflarestream.com/${epUid}/downloads/default.mp4`
                            : null });
                }) }));
        });
    }
    if (!canWatch && !isAdminOrVendor) {
        // Hide actual video URLs for unpurchased paid content (public users only)
        videoObj.videoUrl = null;
        videoObj.cloudflareVideoUid = null;
        // Also hide episode video URLs for series
        if (videoObj.seasons) {
            videoObj.seasons = videoObj.seasons.map((season) => {
                var _a;
                return (Object.assign(Object.assign({}, season), { episodes: (_a = season.episodes) === null || _a === void 0 ? void 0 : _a.map((ep) => (Object.assign(Object.assign({}, ep), { videoUrl: null, downloadUrl: null }))) }));
            });
        }
    }
    return (0, sendResponse_1.sendResponse)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Video retrieved successfully",
        data: Object.assign(Object.assign({}, videoObj), { userPrice: price, userCurrency: currency, hasPurchased,
            isSubscribed,
            canWatch,
            downloadUrl, 
            // Indicate that secure streaming is required
            requiresSecureStream: !video.isFree }),
    });
}));
// Update Watch Video
const updateWatchVideo = (0, catchAsync_1.catchAsync)((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const { id } = req.params;
    const updateData = normalizeHomeFields(Object.assign({}, req.body));
    // Protect critical media fields from being accidentally wiped
    // Only update these fields if a non-empty value is explicitly provided
    const protectedMediaFields = [
        "videoUrl",
        "trailerUrl",
        "thumbnailUrl",
        "posterUrl",
        "cloudflareVideoUid",
        "cloudflareTrailerUid",
    ];
    for (const field of protectedMediaFields) {
        if (field in updateData &&
            (updateData[field] === null ||
                updateData[field] === undefined ||
                updateData[field] === "")) {
            delete updateData[field];
        }
    }
    // Recalculate total episodes if seasons updated
    if (updateData.seasons) {
        updateData.totalEpisodes = updateData.seasons.reduce((total, season) => { var _a; return total + (((_a = season.episodes) === null || _a === void 0 ? void 0 : _a.length) || 0); }, 0);
    }
    const video = yield watch_videos_model_1.WatchVideo.findByIdAndUpdate(id, updateData, {
        new: true,
    }).populate(HOME_POPULATE);
    if (!video) {
        return (0, sendResponse_1.sendResponse)(res, {
            statusCode: http_status_1.default.NOT_FOUND,
            success: false,
            message: "Video not found",
            data: null,
        });
    }
    return (0, sendResponse_1.sendResponse)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Video updated successfully",
        data: video,
    });
}));
// Delete Watch Video (hard delete)
const deleteWatchVideo = (0, catchAsync_1.catchAsync)((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const { id } = req.params;
    const video = yield watch_videos_model_1.WatchVideo.findByIdAndDelete(id);
    if (!video) {
        return (0, sendResponse_1.sendResponse)(res, {
            statusCode: http_status_1.default.NOT_FOUND,
            success: false,
            message: "Video not found",
            data: null,
        });
    }
    return (0, sendResponse_1.sendResponse)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Video deleted successfully",
        data: video,
    });
}));
// Get Featured Videos
const getFeaturedVideos = (0, catchAsync_1.catchAsync)((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const { limit = 10 } = req.query;
    const videos = yield watch_videos_model_1.WatchVideo.find({
        isActive: true,
        status: "published",
        isFeatured: true,
    })
        .populate("channelId", "name logoUrl isVerified")
        .sort({ viewCount: -1 })
        .limit(Number(limit))
        .lean({ defaults: true });
    yield (0, refCache_1.populateWithRefCache)(videos, HOME_POPULATE_SPECS);
    return (0, sendResponse_1.sendResponse)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Featured videos retrieved",
        data: videos,
    });
}));
// Get Trending Videos
const getTrendingVideos = (0, catchAsync_1.catchAsync)((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const { limit = 10 } = req.query;
    // Get videos with most views in last 7 days
    const weekAgo = new Date();
    weekAgo.setDate(weekAgo.getDate() - 7);
    const videos = yield watch_videos_model_1.WatchVideo.find({
        isActive: true,
        status: "published",
        updatedAt: { $gte: weekAgo },
    })
        .populate("channelId", "name logoUrl isVerified")
        .sort({ viewCount: -1 })
        .limit(Number(limit))
        .lean({ defaults: true });
    yield (0, refCache_1.populateWithRefCache)(videos, HOME_POPULATE_SPECS);
    return (0, sendResponse_1.sendResponse)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Trending videos retrieved",
        data: videos,
    });
}));
// Get Videos by Channel
const getVideosByChannel = (0, catchAsync_1.catchAsync)((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const { channelId } = req.params;
    const { page = 1, limit = 10 } = req.query;
    const skip = (Number(page) - 1) * Number(limit);
    const [videos, total] = yield Promise.all([
        watch_videos_model_1.WatchVideo.find({
            channelId,
            isActive: true,
            status: "published",
        })
            .sort({ createdAt: -1 })
            .skip(skip)
            .limit(Number(limit))
            .lean({ defaults: true }),
        watch_videos_model_1.WatchVideo.countDocuments({
            channelId,
            isActive: true,
            status: "published",
        }),
    ]);
    yield (0, refCache_1.populateWithRefCache)(videos, HOME_POPULATE_SPECS);
    return (0, sendResponse_1.sendResponse)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Channel videos retrieved",
        data: videos,
        meta: {
            page: Number(page),
            limit: Number(limit),
            total,
            totalPages: Math.ceil(total / Number(limit)),
        },
    });
}));
// Get Recommended Videos
const getRecommendedVideos = (0, catchAsync_1.catchAsync)((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const { videoId, limit = 10 } = req.query;
    let query = {
        isActive: true,
        status: "published",
    };
    if (videoId) {
        const currentVideo = yield watch_videos_model_1.WatchVideo.findById(videoId)
            .select("genres category channelId")
            .lean();
        if (currentVideo) {
            query.$or = [
                { genres: { $in: currentVideo.genres } },
                { category: currentVideo.category },
                { channelId: currentVideo.channelId },
            ];
            query._id = { $ne: videoId };
        }
    }
    const videos = yield watch_videos_model_1.WatchVideo.find(query)
        .populate("channelId", "name logoUrl isVerified")
        .sort({ viewCount: -1, averageRating: -1 })
        .limit(Number(limit))
        .lean({ defaults: true });
    yield (0, refCache_1.populateWithRefCache)(videos, HOME_POPULATE_SPECS);
    return (0, sendResponse_1.sendResponse)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Recommended videos retrieved",
        data: videos,
    });
}));
// ==================== EPISODE CONTROLLERS ====================
// Add Episode to Season
const addEpisode = (0, catchAsync_1.catchAsync)((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    var _a;
    const { videoId, seasonNumber } = req.params;
    const episodeData = req.body;
    const video = yield watch_videos_model_1.WatchVideo.findById(videoId);
    if (!video || video.videoType !== "series") {
        return (0, sendResponse_1.sendResponse)(res, {
            statusCode: http_status_1.default.BAD_REQUEST,
            success: false,
            message: "Video not found or not a series",
            data: null,
        });
    }
    const seasonIndex = (_a = video.seasons) === null || _a === void 0 ? void 0 : _a.findIndex((s) => s.seasonNumber === Number(seasonNumber));
    if (seasonIndex === undefined || seasonIndex === -1) {
        return (0, sendResponse_1.sendResponse)(res, {
            statusCode: http_status_1.default.NOT_FOUND,
            success: false,
            message: "Season not found",
            data: null,
        });
    }
    video.seasons[seasonIndex].episodes.push(episodeData);
    video.totalEpisodes = video.seasons.reduce((total, season) => total + season.episodes.length, 0);
    yield video.save();
    yield video.populate(HOME_POPULATE);
    return (0, sendResponse_1.sendResponse)(res, {
        statusCode: http_status_1.default.CREATED,
        success: true,
        message: "Episode added successfully",
        data: video,
    });
}));
// Add Season
const addSeason = (0, catchAsync_1.catchAsync)((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const { videoId } = req.params;
    const seasonData = req.body;
    const video = yield watch_videos_model_1.WatchVideo.findById(videoId);
    if (!video || video.videoType !== "series") {
        return (0, sendResponse_1.sendResponse)(res, {
            statusCode: http_status_1.default.BAD_REQUEST,
            success: false,
            message: "Video not found or not a series",
            data: null,
        });
    }
    if (!video.seasons)
        video.seasons = [];
    video.seasons.push(seasonData);
    yield video.save();
    yield video.populate(HOME_POPULATE);
    return (0, sendResponse_1.sendResponse)(res, {
        statusCode: http_status_1.default.CREATED,
        success: true,
        message: "Season added successfully",
        data: video,
    });
}));
// ==================== CATEGORY CONTROLLERS ====================
// Create Category
const createCategory = (0, catchAsync_1.catchAsync)((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const categoryData = Object.assign({}, req.body);
    // Clean up empty string values that should be null or undefined
    if (categoryData.parentId === "" || categoryData.parentId === null) {
        delete categoryData.parentId;
    }
    if (categoryData.imageUrl === "") {
        delete categoryData.imageUrl;
    }
    if (categoryData.iconUrl === "") {
        delete categoryData.iconUrl;
    }
    if (categoryData.description === "") {
        delete categoryData.description;
    }
    const existingCategory = yield watch_videos_model_1.WatchVideoCategory.findOne({
        name: categoryData.name,
    });
    if (existingCategory) {
        return (0, sendResponse_1.sendResponse)(res, {
            statusCode: http_status_1.default.BAD_REQUEST,
            success: false,
            message: "Category already exists",
            data: null,
        });
    }
    const category = yield watch_videos_model_1.WatchVideoCategory.create(categoryData);
    (0, refCache_1.invalidateRefCache)("WatchVideoCategory");
    return (0, sendResponse_1.sendResponse)(res, {
        statusCode: http_status_1.default.CREATED,
        success: true,
        message: "Category created successfully",
        data: category,
    });
}));
// Get All Categories
const getAllCategories = (0, catchAsync_1.catchAsync)((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const categories = yield watch_videos_model_1.WatchVideoCategory.find({ isActive: true })
        .sort({
        order: 1,
        name: 1,
    })
        .lean({ defaults: true });
    return (0, sendResponse_1.sendResponse)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Categories retrieved successfully",
        data: categories,
    });
}));
// Update Category
const updateCategory = (0, catchAsync_1.catchAsync)((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const { id } = req.params;
    const updateData = Object.assign({}, req.body);
    // Clean up empty string values that should be null or undefined
    if (updateData.parentId === "" || updateData.parentId === null) {
        updateData.parentId = null; // Set to null to clear the parent
    }
    if (updateData.imageUrl === "") {
        delete updateData.imageUrl;
    }
    if (updateData.iconUrl === "") {
        delete updateData.iconUrl;
    }
    const category = yield watch_videos_model_1.WatchVideoCategory.findByIdAndUpdate(id, updateData, {
        new: true,
    });
    if (!category) {
        return (0, sendResponse_1.sendResponse)(res, {
            statusCode: http_status_1.default.NOT_FOUND,
            success: false,
            message: "Category not found",
            data: null,
        });
    }
    (0, refCache_1.invalidateRefCache)("WatchVideoCategory");
    return (0, sendResponse_1.sendResponse)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Category updated successfully",
        data: category,
    });
}));
// Delete Category
const deleteCategory = (0, catchAsync_1.catchAsync)((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const { id } = req.params;
    const category = yield watch_videos_model_1.WatchVideoCategory.findByIdAndUpdate(id, { isActive: false }, { new: true });
    if (!category) {
        return (0, sendResponse_1.sendResponse)(res, {
            statusCode: http_status_1.default.NOT_FOUND,
            success: false,
            message: "Category not found",
            data: null,
        });
    }
    (0, refCache_1.invalidateRefCache)("WatchVideoCategory");
    return (0, sendResponse_1.sendResponse)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Category deleted successfully",
        data: category,
    });
}));
// ==================== REVIEW & RATING CONTROLLERS ====================
// Add/Update Review
const addReview = (0, catchAsync_1.catchAsync)((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const { videoId } = req.params;
    const { userId, rating, reviewText } = req.body;
    // Check if user has purchased the video
    const hasPurchased = yield watch_videos_model_1.VideoPurchase.findOne({
        userId,
        videoId,
        paymentStatus: "completed",
    });
    const video = yield watch_videos_model_1.WatchVideo.findById(videoId);
    if (!video) {
        return (0, sendResponse_1.sendResponse)(res, {
            statusCode: http_status_1.default.NOT_FOUND,
            success: false,
            message: "Video not found",
            data: null,
        });
    }
    // Upsert review
    const review = yield watch_videos_model_1.VideoReview.findOneAndUpdate({ videoId, userId }, { rating, reviewText, isVerified: !!hasPurchased }, { upsert: true, new: true });
    // Recalculate average rating
    const allReviews = yield watch_videos_model_1.VideoReview.find({ videoId });
    const avgRating = allReviews.reduce((sum, r) => sum + r.rating, 0) / allReviews.length;
    yield watch_videos_model_1.WatchVideo.findByIdAndUpdate(videoId, {
        averageRating: avgRating,
        totalRatings: allReviews.length,
    });
    return (0, sendResponse_1.sendResponse)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Review submitted successfully",
        data: review,
    });
}));
// Get Video Reviews
const getVideoReviews = (0, catchAsync_1.catchAsync)((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const { videoId } = req.params;
    const { page = 1, limit = 10 } = req.query;
    const skip = (Number(page) - 1) * Number(limit);
    const [reviews, total] = yield Promise.all([
        watch_videos_model_1.VideoReview.find({ videoId })
            .populate("userId", "name image")
            .sort({ createdAt: -1 })
            .skip(skip)
            .limit(Number(limit))
            .lean({ defaults: true }),
        watch_videos_model_1.VideoReview.countDocuments({ videoId }),
    ]);
    return (0, sendResponse_1.sendResponse)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Reviews retrieved successfully",
        data: reviews,
        meta: {
            page: Number(page),
            limit: Number(limit),
            total,
            totalPages: Math.ceil(total / Number(limit)),
        },
    });
}));
// ==================== LIKE CONTROLLERS ====================
// Toggle Like
const toggleLike = (0, catchAsync_1.catchAsync)((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const { videoId } = req.params;
    const { userId } = req.body;
    const existingLike = yield watch_videos_model_1.VideoLike.findOne({ videoId, userId });
    if (existingLike) {
        yield watch_videos_model_1.VideoLike.deleteOne({ _id: existingLike._id });
        const video = yield watch_videos_model_1.WatchVideo.findByIdAndUpdate(videoId, { $inc: { likeCount: -1 } }, { new: true });
        const newLikeCount = Math.max(0, (video === null || video === void 0 ? void 0 : video.likeCount) || 0);
        if (video && video.likeCount < 0) {
            yield watch_videos_model_1.WatchVideo.findByIdAndUpdate(videoId, { likeCount: 0 });
        }
        return (0, sendResponse_1.sendResponse)(res, {
            statusCode: http_status_1.default.OK,
            success: true,
            message: "Like removed",
            data: { liked: false, likeCount: newLikeCount },
        });
    }
    else {
        yield watch_videos_model_1.VideoLike.create({ videoId, userId });
        const video = yield watch_videos_model_1.WatchVideo.findByIdAndUpdate(videoId, { $inc: { likeCount: 1 } }, { new: true });
        return (0, sendResponse_1.sendResponse)(res, {
            statusCode: http_status_1.default.OK,
            success: true,
            message: "Video liked",
            data: { liked: true, likeCount: (video === null || video === void 0 ? void 0 : video.likeCount) || 1 },
        });
    }
}));
// Check Like Status
const checkLikeStatus = (0, catchAsync_1.catchAsync)((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const { videoId, userId } = req.params;
    const like = yield watch_videos_model_1.VideoLike.exists({ videoId, userId });
    return (0, sendResponse_1.sendResponse)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Like status retrieved",
        data: { liked: !!like },
    });
}));
// ==================== WATCH HISTORY CONTROLLERS ====================
// Update Watch Progress
const updateWatchProgress = (0, catchAsync_1.catchAsync)((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const { videoId } = req.params;
    const { userId, watchedDuration, totalDuration, episodeId, seasonNumber, episodeNumber, } = req.body;
    const progress = Math.round((watchedDuration / totalDuration) * 100);
    const isCompleted = progress >= 90;
    const history = yield watch_videos_model_1.VideoWatchHistory.findOneAndUpdate({ userId, videoId, episodeId: episodeId || null }, {
        watchedDuration,
        totalDuration,
        progress,
        isCompleted,
        seasonNumber,
        episodeNumber,
        lastWatchedAt: new Date(),
    }, { upsert: true, new: true });
    return (0, sendResponse_1.sendResponse)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Watch progress updated",
        data: history,
    });
}));
// Get Watch History
const getWatchHistory = (0, catchAsync_1.catchAsync)((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const { userId } = req.params;
    const { page = 1, limit = 20 } = req.query;
    const skip = (Number(page) - 1) * Number(limit);
    const [history, total] = yield Promise.all([
        watch_videos_model_1.VideoWatchHistory.find({ userId })
            .populate("videoId", "title thumbnailUrl duration videoType")
            .sort({ lastWatchedAt: -1 })
            .skip(skip)
            .limit(Number(limit))
            .lean({ defaults: true }),
        watch_videos_model_1.VideoWatchHistory.countDocuments({ userId }),
    ]);
    return (0, sendResponse_1.sendResponse)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Watch history retrieved",
        data: history,
        meta: {
            page: Number(page),
            limit: Number(limit),
            total,
            totalPages: Math.ceil(total / Number(limit)),
        },
    });
}));
// Get Continue Watching
const getContinueWatching = (0, catchAsync_1.catchAsync)((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const { userId } = req.params;
    const { limit = 10 } = req.query;
    const history = yield watch_videos_model_1.VideoWatchHistory.find({
        userId,
        isCompleted: false,
        progress: { $gt: 0, $lt: 90 },
    })
        .populate("videoId", "title thumbnailUrl posterUrl duration videoType channelId")
        .sort({ lastWatchedAt: -1 })
        .limit(Number(limit))
        .lean({ defaults: true });
    return (0, sendResponse_1.sendResponse)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Continue watching list retrieved",
        data: history,
    });
}));
// ==================== USER PURCHASES ====================
// Get User's Purchased Videos
const getUserPurchases = (0, catchAsync_1.catchAsync)((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const { userId } = req.params;
    const { page = 1, limit = 20 } = req.query;
    const skip = (Number(page) - 1) * Number(limit);
    const [purchases, total] = yield Promise.all([
        watch_videos_model_1.VideoPurchase.find({
            userId,
            paymentStatus: "completed",
            $or: [{ expiresAt: null }, { expiresAt: { $gt: new Date() } }],
        })
            .populate("videoId", "title thumbnailUrl posterUrl duration videoType")
            .sort({ purchasedAt: -1 })
            .skip(skip)
            .limit(Number(limit))
            .lean({ defaults: true }),
        watch_videos_model_1.VideoPurchase.countDocuments({
            userId,
            paymentStatus: "completed",
        }),
    ]);
    return (0, sendResponse_1.sendResponse)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "User purchases retrieved",
        data: purchases,
        meta: {
            page: Number(page),
            limit: Number(limit),
            total,
            totalPages: Math.ceil(total / Number(limit)),
        },
    });
}));
// Check if user has access to video
const checkVideoAccess = (0, catchAsync_1.catchAsync)((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const { videoId, userId } = req.params;
    const video = yield watch_videos_model_1.WatchVideo.findById(videoId);
    if (!video) {
        return (0, sendResponse_1.sendResponse)(res, {
            statusCode: http_status_1.default.NOT_FOUND,
            success: false,
            message: "Video not found",
            data: null,
        });
    }
    if (video.isFree) {
        return (0, sendResponse_1.sendResponse)(res, {
            statusCode: http_status_1.default.OK,
            success: true,
            message: "Video is free to watch",
            data: { hasAccess: true, reason: "free" },
        });
    }
    const purchase = yield watch_videos_model_1.VideoPurchase.findOne({
        userId,
        videoId,
        paymentStatus: "completed",
        $or: [{ expiresAt: null }, { expiresAt: { $gt: new Date() } }],
    });
    return (0, sendResponse_1.sendResponse)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Access status retrieved",
        data: {
            hasAccess: !!purchase,
            reason: purchase ? "purchased" : "not_purchased",
            purchase: purchase || null,
        },
    });
}));
// ==================== SECURE VIDEO STREAMING ====================
// Generate secure signed token for video streaming
const generateStreamToken = (videoId, userId, expiresInMinutes = 60) => {
    const payload = {
        videoId,
        userId,
        iat: Math.floor(Date.now() / 1000),
        exp: Math.floor(Date.now() / 1000) + expiresInMinutes * 60,
        nonce: crypto_1.default.randomBytes(16).toString("hex"),
    };
    const secret = process.env.JWT_SECRET || "your-secret-key";
    return jsonwebtoken_1.default.sign(payload, secret);
};
// Verify stream token
const verifyStreamToken = (token) => {
    try {
        const secret = process.env.JWT_SECRET || "your-secret-key";
        const payload = jsonwebtoken_1.default.verify(token, secret);
        return { valid: true, payload };
    }
    catch (error) {
        return { valid: false, error: error.message };
    }
};
// Get secure video stream URL (only for authorized users)
const getSecureVideoStream = (0, catchAsync_1.catchAsync)((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const { videoId } = req.params;
    const { userId, token } = req.query;
    if (!videoId) {
        return (0, sendResponse_1.sendResponse)(res, {
            statusCode: http_status_1.default.BAD_REQUEST,
            success: false,
            message: "Video ID is required",
            data: null,
        });
    }
    // Find the video
    const video = yield watch_videos_model_1.WatchVideo.findById(videoId);
    if (!video || !video.isActive) {
        return (0, sendResponse_1.sendResponse)(res, {
            statusCode: http_status_1.default.NOT_FOUND,
            success: false,
            message: "Video not found",
            data: null,
        });
    }
    // If video is free, generate stream token and return URL
    if (video.isFree) {
        const streamToken = generateStreamToken(videoId, userId || "anonymous", 60);
        const videoDataFree = video;
        const cfCodeFree = process.env.CLOUDFLARE_STREAM_CUSTOMER_CODE;
        // Resolve UID: prefer stored field, fall back to extracting from videoUrl
        let freeUid = videoDataFree.cloudflareVideoUid || null;
        if (!freeUid && videoDataFree.videoUrl) {
            const m = videoDataFree.videoUrl.match(/cloudflarestream\.com\/([a-f0-9]+)\//i);
            if (m)
                freeUid = m[1];
        }
        const downloadUrlFree = freeUid && cfCodeFree
            ? `https://customer-${cfCodeFree}.cloudflarestream.com/${freeUid}/downloads/default.mp4`
            : null;
        return (0, sendResponse_1.sendResponse)(res, {
            statusCode: http_status_1.default.OK,
            success: true,
            message: "Stream URL generated",
            data: {
                streamUrl: video.videoUrl,
                streamToken,
                expiresAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(), // 1 hour
                isSecured: true,
                downloadUrl: downloadUrlFree,
            },
        });
    }
    // For paid videos, verify user has purchased
    if (!userId) {
        return (0, sendResponse_1.sendResponse)(res, {
            statusCode: http_status_1.default.UNAUTHORIZED,
            success: false,
            message: "Authentication required to access this video",
            data: null,
        });
    }
    // Check if user has valid purchase
    const purchase = yield watch_videos_model_1.VideoPurchase.findOne({
        userId,
        videoId,
        paymentStatus: "completed",
        $or: [{ expiresAt: null }, { expiresAt: { $gt: new Date() } }],
    });
    if (!purchase) {
        return (0, sendResponse_1.sendResponse)(res, {
            statusCode: http_status_1.default.FORBIDDEN,
            success: false,
            message: "You need to purchase this video to watch",
            data: { requiresPurchase: true },
        });
    }
    // Generate secure stream token
    const streamToken = generateStreamToken(videoId, userId, 60);
    // For Cloudflare Stream videos, we can use their signed URLs feature
    // For regular videos, return the URL with our signed token
    const videoData = video;
    const cfCode = process.env.CLOUDFLARE_STREAM_CUSTOMER_CODE;
    // Resolve UID: prefer stored field, fall back to extracting from videoUrl
    let resolvedUid = videoData.cloudflareVideoUid || null;
    if (!resolvedUid && videoData.videoUrl) {
        const m = videoData.videoUrl.match(/cloudflarestream\.com\/([a-f0-9]+)\//i);
        if (m)
            resolvedUid = m[1];
    }
    const downloadUrl = resolvedUid && cfCode
        ? `https://customer-${cfCode}.cloudflarestream.com/${resolvedUid}/downloads/default.mp4`
        : null;
    return (0, sendResponse_1.sendResponse)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Stream URL generated",
        data: {
            streamUrl: videoData.videoUrl,
            streamToken,
            expiresAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(), // 1 hour
            isSecured: true,
            cloudflareVideoUid: videoData.cloudflareVideoUid || null,
            downloadUrl,
        },
    });
}));
// Verify stream access (middleware endpoint for video proxy)
const verifyStreamAccess = (0, catchAsync_1.catchAsync)((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const { token } = req.query;
    if (!token) {
        return (0, sendResponse_1.sendResponse)(res, {
            statusCode: http_status_1.default.UNAUTHORIZED,
            success: false,
            message: "Stream token is required",
            data: null,
        });
    }
    const verification = verifyStreamToken(token);
    if (!verification.valid) {
        return (0, sendResponse_1.sendResponse)(res, {
            statusCode: http_status_1.default.UNAUTHORIZED,
            success: false,
            message: "Invalid or expired stream token",
            data: { error: verification.error },
        });
    }
    return (0, sendResponse_1.sendResponse)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Stream access verified",
        data: {
            videoId: verification.payload.videoId,
            userId: verification.payload.userId,
            expiresAt: new Date(verification.payload.exp * 1000).toISOString(),
        },
    });
}));
// ==================== VIDEO EXPIRY MANAGEMENT (Admin) ====================
// Get scheduled/expiring videos
const getScheduledVideos = (0, catchAsync_1.catchAsync)((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const { status, daysAhead = 7 } = req.query;
    const now = new Date();
    let query = { isScheduled: true, isActive: true };
    if (status === "upcoming") {
        // Videos that will become visible in the future
        query.visibleFrom = { $gt: now };
    }
    else if (status === "expiring") {
        // Videos expiring soon
        const futureDate = new Date(now.getTime() + Number(daysAhead) * 24 * 60 * 60 * 1000);
        query.visibleUntil = { $gte: now, $lte: futureDate };
    }
    else if (status === "expired") {
        // Already expired videos
        query.visibleUntil = { $lt: now };
    }
    const videos = yield watch_videos_model_1.WatchVideo.find(query)
        .select("title thumbnailUrl visibleFrom visibleUntil autoDeleteOnExpiry status createdAt homeSection homeSectionTitle PopularGenres PopularLanguages sectionType order homeBanner")
        .populate(HOME_POPULATE)
        .sort({ visibleUntil: 1 });
    return (0, sendResponse_1.sendResponse)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Scheduled videos retrieved",
        data: videos,
    });
}));
// Manually process expired videos
const processExpiredVideosManually = (0, catchAsync_1.catchAsync)((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const result = yield videoExpiryScheduler_1.default.processExpiredContent();
    return (0, sendResponse_1.sendResponse)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Expired videos processed",
        data: result,
    });
}));
// Get upcoming expiring videos for dashboard
const getUpcomingExpiringVideos = (0, catchAsync_1.catchAsync)((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const { daysAhead = 7 } = req.query;
    const videos = yield videoExpiryScheduler_1.default.getUpcomingExpiringContent(Number(daysAhead));
    return (0, sendResponse_1.sendResponse)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Upcoming expiring videos retrieved",
        data: videos,
    });
}));
exports.WatchVideoController = {
    // Channel
    createChannel,
    getAllChannels,
    getChannelById,
    updateChannel,
    deleteChannel,
    subscribeToChannel,
    unsubscribeFromChannel,
    toggleNotification,
    checkSubscription,
    getUserSubscriptions,
    // Watch Videos
    getWatchVideoFormOptions,
    createWatchVideo,
    getAllWatchVideos,
    getWatchVideoById,
    updateWatchVideo,
    deleteWatchVideo,
    getFeaturedVideos,
    getTrendingVideos,
    getVideosByChannel,
    getRecommendedVideos,
    // Episodes & Seasons
    addEpisode,
    addSeason,
    // Categories
    createCategory,
    getAllCategories,
    updateCategory,
    deleteCategory,
    // Reviews
    addReview,
    getVideoReviews,
    // Likes
    toggleLike,
    checkLikeStatus,
    // Watch History
    updateWatchProgress,
    getWatchHistory,
    getContinueWatching,
    // Purchases
    getUserPurchases,
    checkVideoAccess,
    // Deep Link Redirect
    handleDeepLinkRedirect,
    // Video Expiry Management (Admin)
    getScheduledVideos,
    processExpiredVideosManually,
    getUpcomingExpiringVideos,
    // Secure Video Streaming
    getSecureVideoStream,
    verifyStreamAccess,
};
