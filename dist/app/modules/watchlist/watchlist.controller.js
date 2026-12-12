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
exports.WatchlistController = void 0;
const http_status_1 = __importDefault(require("http-status"));
const mongoose_1 = require("mongoose");
const catchAsync_1 = require("../../utils/catchAsync");
const sendResponse_1 = require("../../utils/sendResponse");
const watchlist_model_1 = require("./watchlist.model");
const watch_videos_model_1 = require("../watch-videos/watch-videos.model");
const movies_model_1 = __importDefault(require("../movies/movies.model"));
const events_model_1 = __importDefault(require("../events/events.model"));
const ITEM_TYPES = ["watch-video", "movie", "event"];
const isValidItem = (itemType, itemId) => ITEM_TYPES.includes(String(itemType)) && (0, mongoose_1.isValidObjectId)(itemId);
// Add item to watchlist
const addToWatchlist = (0, catchAsync_1.catchAsync)((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const user = req.user;
    const { itemType, itemId } = req.body;
    if (!user) {
        return (0, sendResponse_1.sendResponse)(res, {
            statusCode: http_status_1.default.UNAUTHORIZED,
            success: false,
            message: "Please login to add items to watchlist",
            data: null,
        });
    }
    if (!isValidItem(itemType, itemId)) {
        return (0, sendResponse_1.sendResponse)(res, {
            statusCode: http_status_1.default.BAD_REQUEST,
            success: false,
            message: "Invalid itemType or itemId",
            data: null,
        });
    }
    // Check if item already exists in watchlist & verify referenced item exists (in parallel)
    const [existingItem, itemExists] = yield Promise.all([
        watchlist_model_1.Watchlist.exists({ userId: user._id, itemType, itemId }),
        itemType === "watch-video"
            ? watch_videos_model_1.WatchVideo.exists({ _id: itemId })
            : itemType === "movie"
                ? movies_model_1.default.exists({ _id: itemId })
                : itemType === "event"
                    ? events_model_1.default.exists({ _id: itemId })
                    : Promise.resolve(null),
    ]);
    if (existingItem) {
        return (0, sendResponse_1.sendResponse)(res, {
            statusCode: http_status_1.default.BAD_REQUEST,
            success: false,
            message: "Item already in watchlist",
            data: null,
        });
    }
    if (!itemExists) {
        return (0, sendResponse_1.sendResponse)(res, {
            statusCode: http_status_1.default.NOT_FOUND,
            success: false,
            message: "Item not found",
            data: null,
        });
    }
    // upsert: double click par duplicate key error nahi aayega
    const watchlistItem = yield watchlist_model_1.Watchlist.findOneAndUpdate({ userId: user._id, itemType, itemId }, { $setOnInsert: { userId: user._id, itemType, itemId } }, { upsert: true, new: true });
    return (0, sendResponse_1.sendResponse)(res, {
        statusCode: http_status_1.default.CREATED,
        success: true,
        message: "Added to watchlist successfully",
        data: watchlistItem,
    });
}));
// Remove item from watchlist
const removeFromWatchlist = (0, catchAsync_1.catchAsync)((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const user = req.user;
    const { itemType, itemId } = req.body;
    if (!user) {
        return (0, sendResponse_1.sendResponse)(res, {
            statusCode: http_status_1.default.UNAUTHORIZED,
            success: false,
            message: "Unauthorized",
            data: null,
        });
    }
    if (!isValidItem(itemType, itemId)) {
        return (0, sendResponse_1.sendResponse)(res, {
            statusCode: http_status_1.default.BAD_REQUEST,
            success: false,
            message: "Invalid itemType or itemId",
            data: null,
        });
    }
    const result = yield watchlist_model_1.Watchlist.findOneAndDelete({
        userId: user._id,
        itemType,
        itemId,
    });
    if (!result) {
        return (0, sendResponse_1.sendResponse)(res, {
            statusCode: http_status_1.default.NOT_FOUND,
            success: false,
            message: "Item not found in watchlist",
            data: null,
        });
    }
    return (0, sendResponse_1.sendResponse)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Removed from watchlist successfully",
        data: null,
    });
}));
// Check if item is in watchlist
const checkWatchlistStatus = (0, catchAsync_1.catchAsync)((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const user = req.user;
    const { itemType, itemId } = req.params;
    if (!user) {
        return (0, sendResponse_1.sendResponse)(res, {
            statusCode: http_status_1.default.OK,
            success: true,
            message: "Watchlist status retrieved",
            data: { inWatchlist: false },
        });
    }
    if (!isValidItem(itemType, itemId)) {
        return (0, sendResponse_1.sendResponse)(res, {
            statusCode: http_status_1.default.BAD_REQUEST,
            success: false,
            message: "Invalid itemType or itemId",
            data: null,
        });
    }
    const item = yield watchlist_model_1.Watchlist.exists({
        userId: user._id,
        itemType,
        itemId,
    });
    return (0, sendResponse_1.sendResponse)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Watchlist status retrieved",
        data: { inWatchlist: !!item },
    });
}));
// Get user's watchlist
const getUserWatchlist = (0, catchAsync_1.catchAsync)((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const user = req.user;
    const { itemType } = req.query;
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
    if (!user) {
        return (0, sendResponse_1.sendResponse)(res, {
            statusCode: http_status_1.default.UNAUTHORIZED,
            success: false,
            message: "Unauthorized",
            data: null,
        });
    }
    const query = { userId: user._id };
    if (itemType) {
        query.itemType = itemType;
    }
    const skip = (page - 1) * limit;
    const [items, total] = yield Promise.all([
        watchlist_model_1.Watchlist.find(query).sort({ addedAt: -1 }).skip(skip).limit(limit).lean(),
        watchlist_model_1.Watchlist.countDocuments(query),
    ]);
    // Batch populate items by type (replaces N+1 findById calls with <= 3 $in queries)
    const videoIds = [];
    const movieIds = [];
    const eventIds = [];
    for (const item of items) {
        if (item.itemType === "watch-video")
            videoIds.push(item.itemId);
        else if (item.itemType === "movie")
            movieIds.push(item.itemId);
        else if (item.itemType === "event")
            eventIds.push(item.itemId);
    }
    const [videos, movies, events] = yield Promise.all([
        videoIds.length > 0
            ? watch_videos_model_1.WatchVideo.find({ _id: { $in: videoIds } })
                .select("title thumbnailUrl posterUrl duration videoType genres isFree channelId viewCount likeCount")
                .populate("channelId", "name logoUrl isVerified")
                .lean()
            : Promise.resolve([]),
        movieIds.length > 0
            ? movies_model_1.default.find({ _id: { $in: movieIds } })
                .select("title posterUrl backdropUrl shortDesc description genres releaseDate rating uaCertification duration languages")
                .lean()
            : Promise.resolve([]),
        eventIds.length > 0
            ? events_model_1.default.find({ _id: { $in: eventIds } })
                .select("title posterImage bannerImage shortDescription eventDate location category")
                .lean()
            : Promise.resolve([]),
    ]);
    const videoMap = new Map();
    for (const v of videos)
        videoMap.set(String(v._id), v);
    const movieMap = new Map();
    for (const m of movies)
        movieMap.set(String(m._id), m);
    const eventMap = new Map();
    for (const e of events)
        eventMap.set(String(e._id), e);
    // Re-assemble in exact original order and drop items whose target was deleted
    const validItems = items
        .map((item) => {
        var _a, _b, _c;
        const idStr = String(item.itemId);
        let populatedItem = null;
        if (item.itemType === "watch-video") {
            populatedItem = (_a = videoMap.get(idStr)) !== null && _a !== void 0 ? _a : null;
        }
        else if (item.itemType === "movie") {
            populatedItem = (_b = movieMap.get(idStr)) !== null && _b !== void 0 ? _b : null;
        }
        else if (item.itemType === "event") {
            populatedItem = (_c = eventMap.get(idStr)) !== null && _c !== void 0 ? _c : null;
        }
        return {
            _id: item._id,
            itemType: item.itemType,
            addedAt: item.addedAt,
            item: populatedItem,
        };
    })
        .filter((entry) => entry.item !== null);
    return (0, sendResponse_1.sendResponse)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Watchlist retrieved successfully",
        data: validItems,
        meta: {
            page,
            limit,
            total,
            totalPages: Math.ceil(total / limit),
        },
    });
}));
// Get watchlist counts by type
const getWatchlistCounts = (0, catchAsync_1.catchAsync)((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const user = req.user;
    if (!user) {
        return (0, sendResponse_1.sendResponse)(res, {
            statusCode: http_status_1.default.UNAUTHORIZED,
            success: false,
            message: "Unauthorized",
            data: null,
        });
    }
    const grouped = yield watchlist_model_1.Watchlist.aggregate([
        { $match: { userId: new mongoose_1.Types.ObjectId(user._id) } },
        { $group: { _id: "$itemType", count: { $sum: 1 } } },
    ]);
    let watchVideosCount = 0;
    let moviesCount = 0;
    let eventsCount = 0;
    for (const g of grouped) {
        if (g._id === "watch-video")
            watchVideosCount = g.count;
        else if (g._id === "movie")
            moviesCount = g.count;
        else if (g._id === "event")
            eventsCount = g.count;
    }
    return (0, sendResponse_1.sendResponse)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Watchlist counts retrieved",
        data: {
            watchVideos: watchVideosCount,
            movies: moviesCount,
            events: eventsCount,
            total: watchVideosCount + moviesCount + eventsCount,
        },
    });
}));
exports.WatchlistController = {
    addToWatchlist,
    removeFromWatchlist,
    checkWatchlistStatus,
    getUserWatchlist,
    getWatchlistCounts,
};
