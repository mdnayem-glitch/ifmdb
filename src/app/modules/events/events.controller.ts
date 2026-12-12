import { Request, Response } from "express";
import httpStatus from "http-status";
import Event from "./events.model";
import { catchAsync } from "../../utils/catchAsync";
import { sendResponse } from "../../utils/sendResponse";
import { userInterface } from "../../middlewares/userInterface";
import { getBlockedVendorUserIds } from "../vendor/vendor-block.util";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

// Pagination values from query
const getPagination = (req: Request) => {
  const { page = 1, limit = 10 } = req.query;
  const pageNum = parseInt(page as string);
  const limitNum = parseInt(limit as string);
  const skip = (pageNum - 1) * limitNum;
  return { pageNum, limitNum, skip };
};

// Visibility schedule filter (time-limited events)
const buildVisibilityFilter = (now: Date) => ({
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
const buildPublicFilter = async (extra: Record<string, any> = {}) => {
  const now = new Date();
  const filter: any = {
    isActive: true,
    status: { $in: ["upcoming", "ongoing"] },
    ...buildVisibilityFilter(now),
    ...extra,
  };

  // Hide events owned by blocked vendors (vendorId null = admin-created, preserved by $nin)
  const blockedVendorIds = await getBlockedVendorUserIds();
  if (blockedVendorIds.length > 0) filter.vendorId = { $nin: blockedVendorIds };

  return filter;
};

// Home page fields: "" from a dropdown means "nothing selected" -> null
const normalizeHomeFields = (data: Record<string, any>) => {
  if (data.homeSection === "") data.homeSection = null;
  if (data.homeSectionTitle === "") data.homeSectionTitle = null;
  return data;
};

// ---------------------------------------------------------------------------
// Controllers
// ---------------------------------------------------------------------------

// Create a new event
const createEvent = catchAsync(async (req: Request, res: Response) => {
  const user = (req as userInterface).user;
  const eventData = normalizeHomeFields({ ...req.body });

  // If user is a vendor, add vendorId to the event
  if (user && user.role === "vendor") {
    eventData.vendorId = user._id;
  }

  const newEvent = await Event.create(eventData);

  sendResponse(res, {
    statusCode: httpStatus.CREATED,
    success: true,
    message: "Event created successfully",
    data: newEvent,
  });
});

// Get all events with filtering, searching, and pagination
const getAllEvents = catchAsync(async (req: Request, res: Response) => {
  const user = (req as userInterface).user;
  const {
    search,
    eventType,
    category,
    categoryId,
    eventLanguage,
    city,
    status,
    startDate,
    endDate,
    minPrice,
    maxPrice,
    homeSection,
    homeSectionTitle,
    sectionType,
    homeBanner,
    vendorOnly,
    sortBy = "startDate",
    sortOrder = "asc",
  } = req.query;

  const { pageNum, limitNum, skip } = getPagination(req);

  // Build filter query
  const filter: any = {};
  const andConditions: any[] = [];

  const isAdminOrVendor =
    user && (user.role === "admin" || user.role === "vendor");

  if (!isAdminOrVendor) {
    // Public: only show active events
    filter.isActive = true;
    // Visibility schedule filter
    andConditions.push(buildVisibilityFilter(new Date()));

    // Hide events owned by blocked vendors (admin can block a vendor account).
    // vendorId is null for admin-created events, which $nin preserves.
    const blockedVendorIds = await getBlockedVendorUserIds();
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
        { tags: { $in: [new RegExp(search as string, "i")] } },
      ],
    });
  }

  if (andConditions.length > 0) filter.$and = andConditions;

  if (eventType) filter.eventType = eventType;
  if (category) filter.category = category;
  if (categoryId) filter.categoryId = categoryId;
  if (eventLanguage)
    filter.eventLanguage = { $regex: eventLanguage, $options: "i" };
  if (city) filter["location.city"] = { $regex: city, $options: "i" };
  if (status) filter.status = status;

  // Home page filters
  if (homeSection) filter.homeSection = homeSection;
  if (homeSectionTitle) filter.homeSectionTitle = homeSectionTitle;
  if (sectionType) filter.sectionType = sectionType;
  if (homeBanner !== undefined) filter.homeBanner = homeBanner === "true";

  // Date range filter
  if (startDate || endDate) {
    filter.startDate = {};
    if (startDate) filter.startDate.$gte = new Date(startDate as string);
    if (endDate) filter.startDate.$lte = new Date(endDate as string);
  }

  // Price range filter
  if (minPrice || maxPrice) {
    filter.ticketPrice = {};
    if (minPrice) filter.ticketPrice.$gte = parseFloat(minPrice as string);
    if (maxPrice) filter.ticketPrice.$lte = parseFloat(maxPrice as string);
  }

  // Sort options (when sorting by order, use startDate as tie-breaker)
  const sortOptions: any = {};
  sortOptions[sortBy as string] = sortOrder === "desc" ? -1 : 1;
  if (sortBy === "order") sortOptions.startDate = 1;

  const [events, total] = await Promise.all([
    Event.find(filter)
      .sort(sortOptions)
      .skip(skip)
      .limit(limitNum)
      .lean(),
    Event.countDocuments(filter),
  ]);

  sendResponse(res, {
    statusCode: httpStatus.OK,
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
});

// Get single event by ID
const getEventById = catchAsync(async (req: Request, res: Response) => {
  const user = (req as userInterface).user;
  const { id } = req.params;

  const event = await Event.findById(id).lean({ defaults: true });

  const isAdminOrVendor =
    user && (user.role === "admin" || user.role === "vendor");

  if (!event || (!isAdminOrVendor && !event.isActive)) {
    return sendResponse(res, {
      statusCode: httpStatus.NOT_FOUND,
      success: false,
      message: "Event not found",
      data: null,
    });
  }

  // Check visibility schedule for public access
  if (!isAdminOrVendor && event.isScheduled) {
    const now = new Date();
    if (event.visibleFrom && now < event.visibleFrom) {
      return sendResponse(res, {
        statusCode: httpStatus.FORBIDDEN,
        success: false,
        message: `This event will be visible from ${event.visibleFrom.toLocaleString()}`,
        data: { visibleFrom: event.visibleFrom },
      });
    }
    if (event.visibleUntil && now > event.visibleUntil) {
      return sendResponse(res, {
        statusCode: httpStatus.GONE,
        success: false,
        message: "This event is no longer available",
        data: { expiredAt: event.visibleUntil },
      });
    }
  }

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Event retrieved successfully",
    data: event,
  });
});

// Update event
const updateEvent = catchAsync(async (req: Request, res: Response) => {
  const { id } = req.params;
  const updateData = normalizeHomeFields({ ...req.body });

  // Protect critical media fields from being wiped with empty/null values
  const mediaFields = ["videoUrl", "cloudflareVideoUid", "posterImage"];
  for (const field of mediaFields) {
    if (
      updateData[field] === null ||
      updateData[field] === undefined ||
      updateData[field] === ""
    ) {
      delete updateData[field];
    }
  }

  const updatedEvent = await Event.findByIdAndUpdate(id, updateData, {
    new: true,
    runValidators: true,
  });

  if (!updatedEvent) {
    return sendResponse(res, {
      statusCode: httpStatus.NOT_FOUND,
      success: false,
      message: "Event not found",
      data: null,
    });
  }

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Event updated successfully",
    data: updatedEvent,
  });
});

// Delete event (hard delete)
const deleteEvent = catchAsync(async (req: Request, res: Response) => {
  const { id } = req.params;

  const deletedEvent = await Event.findByIdAndDelete(id);

  if (!deletedEvent) {
    return sendResponse(res, {
      statusCode: httpStatus.NOT_FOUND,
      success: false,
      message: "Event not found",
      data: null,
    });
  }

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Event deleted successfully",
    data: deletedEvent,
  });
});

// Get events by type
const getEventsByType = catchAsync(async (req: Request, res: Response) => {
  const { type } = req.params;
  const { pageNum, limitNum, skip } = getPagination(req);

  const filter = await buildPublicFilter({ eventType: type });

  const [events, total] = await Promise.all([
    Event.find(filter)
      .sort({ startDate: 1 })
      .skip(skip)
      .limit(limitNum)
      .lean(),
    Event.countDocuments(filter),
  ]);

  sendResponse(res, {
    statusCode: httpStatus.OK,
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
});

// Get upcoming events
const getUpcomingEvents = catchAsync(async (req: Request, res: Response) => {
  const { pageNum, limitNum, skip } = getPagination(req);

  const filter = await buildPublicFilter({
    startDate: { $gte: new Date() },
    status: "upcoming",
  });

  const [events, total] = await Promise.all([
    Event.find(filter)
      .sort({ startDate: 1 })
      .skip(skip)
      .limit(limitNum)
      .lean(),
    Event.countDocuments(filter),
  ]);

  sendResponse(res, {
    statusCode: httpStatus.OK,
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
});

// Get events by location/city
const getEventsByLocation = catchAsync(async (req: Request, res: Response) => {
  const { city } = req.params;
  const { pageNum, limitNum, skip } = getPagination(req);

  const filter = await buildPublicFilter({
    "location.city": { $regex: city, $options: "i" },
  });

  const [events, total] = await Promise.all([
    Event.find(filter)
      .sort({ startDate: 1 })
      .skip(skip)
      .limit(limitNum)
      .lean(),
    Event.countDocuments(filter),
  ]);

  sendResponse(res, {
    statusCode: httpStatus.OK,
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
});

// Get best events this week (sorted by ticket sales)
const getBestEventsThisWeek = catchAsync(
  async (req: Request, res: Response) => {
    const { pageNum, limitNum, skip } = getPagination(req);

    const now = new Date();
    const startOfWeek = new Date(now);
    startOfWeek.setDate(now.getDate() - now.getDay());
    startOfWeek.setHours(0, 0, 0, 0);
    const endOfWeek = new Date(startOfWeek);
    endOfWeek.setDate(endOfWeek.getDate() + 7);

    const filter = await buildPublicFilter({
      startDate: { $gte: new Date(), $lte: endOfWeek },
    });

    const [events, total] = await Promise.all([
      Event.find(filter)
        .sort({ totalTicketsSold: -1 })
        .skip(skip)
        .limit(limitNum)
        .populate("categoryId", "name image")
        .lean(),
      Event.countDocuments(filter),
    ]);

    sendResponse(res, {
      statusCode: httpStatus.OK,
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
  },
);

// Get events by category ID
const getEventsByCategory = catchAsync(async (req: Request, res: Response) => {
  const { categoryId } = req.params;
  const { pageNum, limitNum, skip } = getPagination(req);

  const filter = await buildPublicFilter({ categoryId });

  const [events, total] = await Promise.all([
    Event.find(filter)
      .sort({ startDate: 1 })
      .skip(skip)
      .limit(limitNum)
      .populate("categoryId", "name image")
      .lean(),
    Event.countDocuments(filter),
  ]);

  sendResponse(res, {
    statusCode: httpStatus.OK,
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
});

// Get events by language
const getEventsByLanguage = catchAsync(async (req: Request, res: Response) => {
  const { eventLanguage } = req.params;
  const { pageNum, limitNum, skip } = getPagination(req);

  const filter = await buildPublicFilter({
    eventLanguage: { $regex: eventLanguage, $options: "i" },
  });

  const [events, total] = await Promise.all([
    Event.find(filter)
      .sort({ startDate: 1 })
      .skip(skip)
      .limit(limitNum)
      .populate("categoryId", "name image")
      .lean(),
    Event.countDocuments(filter),
  ]);

  sendResponse(res, {
    statusCode: httpStatus.OK,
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
});

// Get home page banner events (homeBanner = true), ordered by `order`
const getHomeBannerEvents = catchAsync(async (req: Request, res: Response) => {
  const { pageNum, limitNum, skip } = getPagination(req);

  const filter = await buildPublicFilter({ homeBanner: true });

  const [events, total] = await Promise.all([
    Event.find(filter)
      .sort({ order: 1, startDate: 1 })
      .skip(skip)
      .limit(limitNum)
      .lean(),
    Event.countDocuments(filter),
  ]);

  sendResponse(res, {
    statusCode: httpStatus.OK,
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
});

// Get events of a home page section (optionally filtered by section title / card type),
// ordered by `order`
const getEventsByHomeSection = catchAsync(
  async (req: Request, res: Response) => {
    const { sectionId } = req.params;
    const { homeSectionTitle, sectionType } = req.query;
    const { pageNum, limitNum, skip } = getPagination(req);

    const extra: Record<string, any> = { homeSection: sectionId };
    if (homeSectionTitle) extra.homeSectionTitle = homeSectionTitle;
    if (sectionType) extra.sectionType = sectionType;

    const filter = await buildPublicFilter(extra);

    const [events, total] = await Promise.all([
      Event.find(filter)
        .sort({ order: 1, startDate: 1 })
        .skip(skip)
        .limit(limitNum)
        .lean(),
      Event.countDocuments(filter),
    ]);

    sendResponse(res, {
      statusCode: httpStatus.OK,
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
  },
);

export const EventController = {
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
