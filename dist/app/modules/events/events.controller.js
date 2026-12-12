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
exports.EventController = void 0;
const http_status_1 = __importDefault(require("http-status"));
const events_model_1 = __importDefault(require("./events.model"));
const catchAsync_1 = require("../../utils/catchAsync");
const sendResponse_1 = require("../../utils/sendResponse");
const vendor_block_util_1 = require("../vendor/vendor-block.util");
// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
// Pagination values from query
const getPagination = (req) => {
    const { page = 1, limit = 10 } = req.query;
    const pageNum = parseInt(page);
    const limitNum = parseInt(limit);
    const skip = (pageNum - 1) * limitNum;
    return { pageNum, limitNum, skip };
};
// Visibility schedule filter (time-limited events)
const buildVisibilityFilter = (now) => ({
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
// Public filter: active + upcoming/ongoing + visible + not owned by blocked vendors.
// `extra` can override any key (for example `status`).
const buildPublicFilter = (...args_1) => __awaiter(void 0, [...args_1], void 0, function* (extra = {}) {
    const now = new Date();
    const filter = Object.assign(Object.assign({ isActive: true, status: { $in: ["upcoming", "ongoing"] } }, buildVisibilityFilter(now)), extra);
    // Hide events owned by blocked vendors (vendorId null = admin-created, preserved by $nin)
    const blockedVendorIds = yield (0, vendor_block_util_1.getBlockedVendorUserIds)();
    if (blockedVendorIds.length > 0)
        filter.vendorId = { $nin: blockedVendorIds };
    return filter;
});
// Home page fields: "" from a dropdown means "nothing selected" -> null
const normalizeHomeFields = (data) => {
    if (data.homeSection === "")
        data.homeSection = null;
    if (data.homeSectionTitle === "")
        data.homeSectionTitle = null;
    return data;
};
// ---------------------------------------------------------------------------
// Controllers
// ---------------------------------------------------------------------------
// Create a new event
const createEvent = (0, catchAsync_1.catchAsync)((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const user = req.user;
    const eventData = normalizeHomeFields(Object.assign({}, req.body));
    // If user is a vendor, add vendorId to the event
    if (user && user.role === "vendor") {
        eventData.vendorId = user._id;
    }
    const newEvent = yield events_model_1.default.create(eventData);
    (0, sendResponse_1.sendResponse)(res, {
        statusCode: http_status_1.default.CREATED,
        success: true,
        message: "Event created successfully",
        data: newEvent,
    });
}));
// Get all events with filtering, searching, and pagination
const getAllEvents = (0, catchAsync_1.catchAsync)((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const user = req.user;
    const { search, eventType, category, categoryId, eventLanguage, city, status, startDate, endDate, minPrice, maxPrice, homeSection, homeSectionTitle, sectionType, homeBanner, vendorOnly, sortBy = "startDate", sortOrder = "asc", } = req.query;
    const { pageNum, limitNum, skip } = getPagination(req);
    // Build filter query
    const filter = {};
    const andConditions = [];
    const isAdminOrVendor = user && (user.role === "admin" || user.role === "vendor");
    if (!isAdminOrVendor) {
        // Public: only show active events
        filter.isActive = true;
        // Visibility schedule filter
        andConditions.push(buildVisibilityFilter(new Date()));
        // Hide events owned by blocked vendors (admin can block a vendor account).
        // vendorId is null for admin-created events, which $nin preserves.
        const blockedVendorIds = yield (0, vendor_block_util_1.getBlockedVendorUserIds)();
        if (blockedVendorIds.length > 0) {
            filter.vendorId = { $nin: blockedVendorIds };
        }
    }
    // Vendor sees only their own events (active or inactive) when vendorOnly=true
    // Admin sees all events without any vendor restriction
    if (user && user.role === "vendor" && vendorOnly === "true") {
        filter.vendorId = user._id;
    }
    // Search goes in $and so it does not overwrite the visibility $or
    if (search) {
        andConditions.push({
            $or: [
                { title: { $regex: search, $options: "i" } },
                { description: { $regex: search, $options: "i" } },
                { shortDesc: { $regex: search, $options: "i" } },
                { tags: { $in: [new RegExp(search, "i")] } },
            ],
        });
    }
    if (andConditions.length > 0)
        filter.$and = andConditions;
    if (eventType)
        filter.eventType = eventType;
    if (category)
        filter.category = category;
    if (categoryId)
        filter.categoryId = categoryId;
    if (eventLanguage)
        filter.eventLanguage = { $regex: eventLanguage, $options: "i" };
    if (city)
        filter["location.city"] = { $regex: city, $options: "i" };
    if (status)
        filter.status = status;
    // Home page filters
    if (homeSection)
        filter.homeSection = homeSection;
    if (homeSectionTitle)
        filter.homeSectionTitle = homeSectionTitle;
    if (sectionType)
        filter.sectionType = sectionType;
    if (homeBanner !== undefined)
        filter.homeBanner = homeBanner === "true";
    // Date range filter
    if (startDate || endDate) {
        filter.startDate = {};
        if (startDate)
            filter.startDate.$gte = new Date(startDate);
        if (endDate)
            filter.startDate.$lte = new Date(endDate);
    }
    // Price range filter
    if (minPrice || maxPrice) {
        filter.ticketPrice = {};
        if (minPrice)
            filter.ticketPrice.$gte = parseFloat(minPrice);
        if (maxPrice)
            filter.ticketPrice.$lte = parseFloat(maxPrice);
    }
    // Sort options (when sorting by order, use startDate as tie-breaker)
    const sortOptions = {};
    sortOptions[sortBy] = sortOrder === "desc" ? -1 : 1;
    if (sortBy === "order")
        sortOptions.startDate = 1;
    const [events, total] = yield Promise.all([
        events_model_1.default.find(filter)
            .sort(sortOptions)
            .skip(skip)
            .limit(limitNum)
            .lean(),
        events_model_1.default.countDocuments(filter),
    ]);
    (0, sendResponse_1.sendResponse)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Events retrieved successfully",
        data: events,
        meta: {
            page: pageNum,
            limit: limitNum,
            total,
            totalPages: Math.ceil(total / limitNum),
        },
    });
}));
// Get single event by ID
const getEventById = (0, catchAsync_1.catchAsync)((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const user = req.user;
    const { id } = req.params;
    const event = yield events_model_1.default.findById(id).lean({ defaults: true });
    const isAdminOrVendor = user && (user.role === "admin" || user.role === "vendor");
    if (!event || (!isAdminOrVendor && !event.isActive)) {
        return (0, sendResponse_1.sendResponse)(res, {
            statusCode: http_status_1.default.NOT_FOUND,
            success: false,
            message: "Event not found",
            data: null,
        });
    }
    // Check visibility schedule for public access
    if (!isAdminOrVendor && event.isScheduled) {
        const now = new Date();
        if (event.visibleFrom && now < event.visibleFrom) {
            return (0, sendResponse_1.sendResponse)(res, {
                statusCode: http_status_1.default.FORBIDDEN,
                success: false,
                message: `This event will be visible from ${event.visibleFrom.toLocaleString()}`,
                data: { visibleFrom: event.visibleFrom },
            });
        }
        if (event.visibleUntil && now > event.visibleUntil) {
            return (0, sendResponse_1.sendResponse)(res, {
                statusCode: http_status_1.default.GONE,
                success: false,
                message: "This event is no longer available",
                data: { expiredAt: event.visibleUntil },
            });
        }
    }
    (0, sendResponse_1.sendResponse)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Event retrieved successfully",
        data: event,
    });
}));
// Update event
const updateEvent = (0, catchAsync_1.catchAsync)((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const { id } = req.params;
    const updateData = normalizeHomeFields(Object.assign({}, req.body));
    // Protect critical media fields from being wiped with empty/null values
    const mediaFields = ["videoUrl", "cloudflareVideoUid", "posterImage"];
    for (const field of mediaFields) {
        if (updateData[field] === null ||
            updateData[field] === undefined ||
            updateData[field] === "") {
            delete updateData[field];
        }
    }
    const updatedEvent = yield events_model_1.default.findByIdAndUpdate(id, updateData, {
        new: true,
        runValidators: true,
    });
    if (!updatedEvent) {
        return (0, sendResponse_1.sendResponse)(res, {
            statusCode: http_status_1.default.NOT_FOUND,
            success: false,
            message: "Event not found",
            data: null,
        });
    }
    (0, sendResponse_1.sendResponse)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Event updated successfully",
        data: updatedEvent,
    });
}));
// Delete event (hard delete)
const deleteEvent = (0, catchAsync_1.catchAsync)((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const { id } = req.params;
    const deletedEvent = yield events_model_1.default.findByIdAndDelete(id);
    if (!deletedEvent) {
        return (0, sendResponse_1.sendResponse)(res, {
            statusCode: http_status_1.default.NOT_FOUND,
            success: false,
            message: "Event not found",
            data: null,
        });
    }
    (0, sendResponse_1.sendResponse)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Event deleted successfully",
        data: deletedEvent,
    });
}));
// Get events by type
const getEventsByType = (0, catchAsync_1.catchAsync)((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const { type } = req.params;
    const { pageNum, limitNum, skip } = getPagination(req);
    const filter = yield buildPublicFilter({ eventType: type });
    const [events, total] = yield Promise.all([
        events_model_1.default.find(filter)
            .sort({ startDate: 1 })
            .skip(skip)
            .limit(limitNum)
            .lean(),
        events_model_1.default.countDocuments(filter),
    ]);
    (0, sendResponse_1.sendResponse)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: `${type} events retrieved successfully`,
        data: events,
        meta: {
            page: pageNum,
            limit: limitNum,
            total,
            totalPages: Math.ceil(total / limitNum),
        },
    });
}));
// Get upcoming events
const getUpcomingEvents = (0, catchAsync_1.catchAsync)((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const { pageNum, limitNum, skip } = getPagination(req);
    const filter = yield buildPublicFilter({
        startDate: { $gte: new Date() },
        status: "upcoming",
    });
    const [events, total] = yield Promise.all([
        events_model_1.default.find(filter)
            .sort({ startDate: 1 })
            .skip(skip)
            .limit(limitNum)
            .lean(),
        events_model_1.default.countDocuments(filter),
    ]);
    (0, sendResponse_1.sendResponse)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Upcoming events retrieved successfully",
        data: events,
        meta: {
            page: pageNum,
            limit: limitNum,
            total,
            totalPages: Math.ceil(total / limitNum),
        },
    });
}));
// Get events by location/city
const getEventsByLocation = (0, catchAsync_1.catchAsync)((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const { city } = req.params;
    const { pageNum, limitNum, skip } = getPagination(req);
    const filter = yield buildPublicFilter({
        "location.city": { $regex: city, $options: "i" },
    });
    const [events, total] = yield Promise.all([
        events_model_1.default.find(filter)
            .sort({ startDate: 1 })
            .skip(skip)
            .limit(limitNum)
            .lean(),
        events_model_1.default.countDocuments(filter),
    ]);
    (0, sendResponse_1.sendResponse)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: `Events in ${city} retrieved successfully`,
        data: events,
        meta: {
            page: pageNum,
            limit: limitNum,
            total,
            totalPages: Math.ceil(total / limitNum),
        },
    });
}));
// Get best events this week (sorted by ticket sales)
const getBestEventsThisWeek = (0, catchAsync_1.catchAsync)((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const { pageNum, limitNum, skip } = getPagination(req);
    const now = new Date();
    const startOfWeek = new Date(now);
    startOfWeek.setDate(now.getDate() - now.getDay());
    startOfWeek.setHours(0, 0, 0, 0);
    const endOfWeek = new Date(startOfWeek);
    endOfWeek.setDate(endOfWeek.getDate() + 7);
    const filter = yield buildPublicFilter({
        startDate: { $gte: new Date(), $lte: endOfWeek },
    });
    const [events, total] = yield Promise.all([
        events_model_1.default.find(filter)
            .sort({ totalTicketsSold: -1 })
            .skip(skip)
            .limit(limitNum)
            .populate("categoryId", "name image")
            .lean(),
        events_model_1.default.countDocuments(filter),
    ]);
    (0, sendResponse_1.sendResponse)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Best events this week retrieved successfully",
        data: events,
        meta: {
            page: pageNum,
            limit: limitNum,
            total,
            totalPages: Math.ceil(total / limitNum),
        },
    });
}));
// Get events by category ID
const getEventsByCategory = (0, catchAsync_1.catchAsync)((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const { categoryId } = req.params;
    const { pageNum, limitNum, skip } = getPagination(req);
    const filter = yield buildPublicFilter({ categoryId });
    const [events, total] = yield Promise.all([
        events_model_1.default.find(filter)
            .sort({ startDate: 1 })
            .skip(skip)
            .limit(limitNum)
            .populate("categoryId", "name image")
            .lean(),
        events_model_1.default.countDocuments(filter),
    ]);
    (0, sendResponse_1.sendResponse)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Events by category retrieved successfully",
        data: events,
        meta: {
            page: pageNum,
            limit: limitNum,
            total,
            totalPages: Math.ceil(total / limitNum),
        },
    });
}));
// Get events by language
const getEventsByLanguage = (0, catchAsync_1.catchAsync)((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const { eventLanguage } = req.params;
    const { pageNum, limitNum, skip } = getPagination(req);
    const filter = yield buildPublicFilter({
        eventLanguage: { $regex: eventLanguage, $options: "i" },
    });
    const [events, total] = yield Promise.all([
        events_model_1.default.find(filter)
            .sort({ startDate: 1 })
            .skip(skip)
            .limit(limitNum)
            .populate("categoryId", "name image")
            .lean(),
        events_model_1.default.countDocuments(filter),
    ]);
    (0, sendResponse_1.sendResponse)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: `Events in ${eventLanguage} retrieved successfully`,
        data: events,
        meta: {
            page: pageNum,
            limit: limitNum,
            total,
            totalPages: Math.ceil(total / limitNum),
        },
    });
}));
// Get home page banner events (homeBanner = true), ordered by `order`
const getHomeBannerEvents = (0, catchAsync_1.catchAsync)((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const { pageNum, limitNum, skip } = getPagination(req);
    const filter = yield buildPublicFilter({ homeBanner: true });
    const [events, total] = yield Promise.all([
        events_model_1.default.find(filter)
            .sort({ order: 1, startDate: 1 })
            .skip(skip)
            .limit(limitNum)
            .lean(),
        events_model_1.default.countDocuments(filter),
    ]);
    (0, sendResponse_1.sendResponse)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Home banner events retrieved successfully",
        data: events,
        meta: {
            page: pageNum,
            limit: limitNum,
            total,
            totalPages: Math.ceil(total / limitNum),
        },
    });
}));
// Get events of a home page section (optionally filtered by section title / card type),
// ordered by `order`
const getEventsByHomeSection = (0, catchAsync_1.catchAsync)((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const { sectionId } = req.params;
    const { homeSectionTitle, sectionType } = req.query;
    const { pageNum, limitNum, skip } = getPagination(req);
    const extra = { homeSection: sectionId };
    if (homeSectionTitle)
        extra.homeSectionTitle = homeSectionTitle;
    if (sectionType)
        extra.sectionType = sectionType;
    const filter = yield buildPublicFilter(extra);
    const [events, total] = yield Promise.all([
        events_model_1.default.find(filter)
            .sort({ order: 1, startDate: 1 })
            .skip(skip)
            .limit(limitNum)
            .lean(),
        events_model_1.default.countDocuments(filter),
    ]);
    (0, sendResponse_1.sendResponse)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: "Home section events retrieved successfully",
        data: events,
        meta: {
            page: pageNum,
            limit: limitNum,
            total,
            totalPages: Math.ceil(total / limitNum),
        },
    });
}));
exports.EventController = {
    createEvent,
    getAllEvents,
    getEventById,
    updateEvent,
    deleteEvent,
    getEventsByType,
    getUpcomingEvents,
    getEventsByLocation,
    getBestEventsThisWeek,
    getEventsByCategory,
    getEventsByLanguage,
    getHomeBannerEvents,
    getEventsByHomeSection,
};
