import { Request, Response } from 'express';
import httpStatus from 'http-status';
import Event from './events.model';
import { catchAsync } from '../../utils/catchAsync';
import { sendResponse } from '../../utils/sendResponse';
import { userInterface } from '../../middlewares/userInterface';
import { getBlockedVendorUserIds } from '../vendor/vendor-block.util';
import { EventBooking } from './event-booking.model';
import { buildEventBookingSnapshot } from './event-booking.controller';

// Create a new event
const createEvent = catchAsync(async (req: Request, res: Response) => {
  const user = (req as userInterface).user;
  const eventData = { ...req.body };
  
  // If user is a vendor, add vendorId to the event
  if (user && user.role === 'vendor') {
    eventData.vendorId = user._id;
  }
  
  const newEvent = await Event.create(eventData);
  
  sendResponse(res, {
    statusCode: httpStatus.CREATED,
    success: true,
    message: 'Event created successfully',
    data: newEvent
  });
});

// Get all events with filtering, searching, and pagination
const getAllEvents = catchAsync(async (req: Request, res: Response) => {
  const user = (req as userInterface).user;
  const {
    page = 1,
    limit = 10,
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
    sortBy = 'startDate',
    sortOrder = 'asc'
  } = req.query;

  const pageNum = parseInt(page as string);
  const limitNum = parseInt(limit as string);
  const skip = (pageNum - 1) * limitNum;

  // Build filter query
  const filter: any = {};

  const isAdminOrVendor = user && (user.role === 'admin' || user.role === 'vendor');

  if (!isAdminOrVendor) {
    // Public: only show active events
    filter.isActive = true;
    // Visibility schedule filter
    const now = new Date();
    filter.$or = [
      { isScheduled: { $ne: true } },
      {
        isScheduled: true,
        $and: [
          { $or: [{ visibleFrom: null }, { visibleFrom: { $lte: now } }] },
          { $or: [{ visibleUntil: null }, { visibleUntil: { $gt: now } }] }
        ]
      }
    ];

    // Hide events owned by blocked vendors (admin can block a vendor account).
    // vendorId is null for admin-created events, which $nin preserves.
    const blockedVendorIds = await getBlockedVendorUserIds();
    if (blockedVendorIds.length > 0) {
      filter.vendorId = { $nin: blockedVendorIds };
    }
  }

  // Vendor always sees only their own events (active or inactive)
  // Admin sees all events without any vendor restriction
  const { vendorOnly } = req.query;
  if (user && user.role === 'vendor' && vendorOnly === 'true') {
    filter.vendorId = user._id;
  }

  if (search) {
    filter.$or = [
      { title: { $regex: search, $options: 'i' } },
      { description: { $regex: search, $options: 'i' } },
      { tags: { $in: [new RegExp(search as string, 'i')] } }
    ];
  }

  if (eventType) filter.eventType = eventType;
  if (category) filter.category = category;
  if (categoryId) filter.categoryId = categoryId;
  if (eventLanguage) filter.eventLanguage = { $regex: eventLanguage, $options: 'i' };
  if (city) filter['location.city'] = { $regex: city, $options: 'i' };
  if (status) filter.status = status;
  if (homeSection) filter.homeSection = homeSection;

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

  // Sort options
  const sortOptions: any = {};
  sortOptions[sortBy as string] = sortOrder === 'desc' ? -1 : 1;

  const events = await Event.find(filter)
    .sort(sortOptions)
    .skip(skip)
    .limit(limitNum)
    .lean();

  const total = await Event.countDocuments(filter);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: 'Events retrieved successfully',
    data: events,
    meta: {
      page: pageNum,
      limit: limitNum,
      total,
      totalPages: Math.ceil(total / limitNum)
    }
  });
});

// Get single event by ID
const getEventById = catchAsync(async (req: Request, res: Response) => {
  const user = (req as userInterface).user;
  const { id } = req.params;
  
  const event = await Event.findById(id);

  const isAdminOrVendorById = user && (user.role === 'admin' || user.role === 'vendor');

  if (!event || (!isAdminOrVendorById && !event.isActive)) {
    return sendResponse(res, {
      statusCode: httpStatus.NOT_FOUND,
      success: false,
      message: 'Event not found',
      data: null
    });
  }

  // Check visibility schedule for public access
  const isAdminOrVendor = user && (user.role === 'admin' || user.role === 'vendor');
  if (!isAdminOrVendor && event.isScheduled) {
    const now = new Date();
    if (event.visibleFrom && now < event.visibleFrom) {
      return sendResponse(res, {
        statusCode: httpStatus.FORBIDDEN,
        success: false,
        message: `This event will be visible from ${event.visibleFrom.toLocaleString()}`,
        data: { visibleFrom: event.visibleFrom }
      });
    }
    if (event.visibleUntil && now > event.visibleUntil) {
      return sendResponse(res, {
        statusCode: httpStatus.GONE,
        success: false,
        message: 'This event is no longer available',
        data: { expiredAt: event.visibleUntil }
      });
    }
  }

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: 'Event retrieved successfully',
    data: event
  });
});

// Update event
const updateEvent = catchAsync(async (req: Request, res: Response) => {
  const { id } = req.params;
  const updateData = { ...req.body };
  
  // Protect critical media fields from being wiped with empty/null values
  const mediaFields = ['videoUrl', 'cloudflareVideoUid', 'posterImage'];
  for (const field of mediaFields) {
    if (updateData[field] === null || updateData[field] === undefined || updateData[field] === '') {
      delete updateData[field];
    }
  }

  const updatedEvent = await Event.findByIdAndUpdate(
    id,
    updateData,
    { new: true, runValidators: true }
  );
  
  if (!updatedEvent) {
    return sendResponse(res, {
      statusCode: httpStatus.NOT_FOUND,
      success: false,
      message: 'Event not found',
      data: null
    });
  }

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: 'Event updated successfully',
    data: updatedEvent
  });
});

// Delete event (hard delete)
const deleteEvent = catchAsync(async (req: Request, res: Response) => {
  const { id } = req.params;

  // Snapshot event title/vendor/metadata onto existing bookings before deleting the Event document
  const existingEvent = await Event.findById(id).lean();
  if (!existingEvent) {
    return sendResponse(res, {
      statusCode: httpStatus.NOT_FOUND,
      success: false,
      message: 'Event not found',
      data: null
    });
  }

  const snapshot = buildEventBookingSnapshot(existingEvent);
  await EventBooking.updateMany(
    { eventId: existingEvent._id },
    { $set: snapshot }
  );

  const deletedEvent = await Event.findByIdAndDelete(id);

  if (!deletedEvent) {
    return sendResponse(res, {
      statusCode: httpStatus.NOT_FOUND,
      success: false,
      message: 'Event not found',
      data: null
    });
  }

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: 'Event deleted successfully',
    data: deletedEvent
  });
});

// Get events by type
const getEventsByType = catchAsync(async (req: Request, res: Response) => {
  const { type } = req.params;
  const { page = 1, limit = 10 } = req.query;

  const pageNum = parseInt(page as string);
  const limitNum = parseInt(limit as string);
  const skip = (pageNum - 1) * limitNum;

  const now = new Date();
  const visibilityFilter = {
    $or: [
      { isScheduled: { $ne: true } },
      {
        isScheduled: true,
        $and: [
          { $or: [{ visibleFrom: null }, { visibleFrom: { $lte: now } }] },
          { $or: [{ visibleUntil: null }, { visibleUntil: { $gt: now } }] }
        ]
      }
    ]
  };

  const filter = { 
    eventType: type, 
    isActive: true,
    status: { $in: ['upcoming', 'ongoing'] },
    ...visibilityFilter
  };

  // Hide events owned by blocked vendors
  const blockedVendorIds = await getBlockedVendorUserIds();
  if (blockedVendorIds.length > 0) (filter as any).vendorId = { $nin: blockedVendorIds };

  const events = await Event.find(filter)
    .sort({ startDate: 1 })
    .skip(skip)
    .limit(limitNum)
    .lean();

  const total = await Event.countDocuments(filter);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: `${type} events retrieved successfully`,
    data: events,
    meta: {
      page: pageNum,
      limit: limitNum,
      total,
      totalPages: Math.ceil(total / limitNum)
    }
  });
});

// Get upcoming events
const getUpcomingEvents = catchAsync(async (req: Request, res: Response) => {
  const { page = 1, limit = 10 } = req.query;

  const pageNum = parseInt(page as string);
  const limitNum = parseInt(limit as string);
  const skip = (pageNum - 1) * limitNum;

  const now = new Date();
  const visibilityFilter = {
    $or: [
      { isScheduled: { $ne: true } },
      {
        isScheduled: true,
        $and: [
          { $or: [{ visibleFrom: null }, { visibleFrom: { $lte: now } }] },
          { $or: [{ visibleUntil: null }, { visibleUntil: { $gt: now } }] }
        ]
      }
    ]
  };

  const filter = {
    startDate: { $gte: now },
    status: 'upcoming',
    isActive: true,
    ...visibilityFilter
  };

  // Hide events owned by blocked vendors
  const blockedVendorIds = await getBlockedVendorUserIds();
  if (blockedVendorIds.length > 0) (filter as any).vendorId = { $nin: blockedVendorIds };

  const events = await Event.find(filter)
    .sort({ startDate: 1 })
    .skip(skip)
    .limit(limitNum)
    .lean();

  const total = await Event.countDocuments(filter);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: 'Upcoming events retrieved successfully',
    data: events,
    meta: {
      page: pageNum,
      limit: limitNum,
      total,
      totalPages: Math.ceil(total / limitNum)
    }
  });
});

// Get events by location/city
const getEventsByLocation = catchAsync(async (req: Request, res: Response) => {
  const { city } = req.params;
  const { page = 1, limit = 10 } = req.query;

  const pageNum = parseInt(page as string);
  const limitNum = parseInt(limit as string);
  const skip = (pageNum - 1) * limitNum;

  const now = new Date();
  const visibilityFilter = {
    $or: [
      { isScheduled: { $ne: true } },
      {
        isScheduled: true,
        $and: [
          { $or: [{ visibleFrom: null }, { visibleFrom: { $lte: now } }] },
          { $or: [{ visibleUntil: null }, { visibleUntil: { $gt: now } }] }
        ]
      }
    ]
  };

  const filter = {
    'location.city': { $regex: city, $options: 'i' },
    isActive: true,
    status: { $in: ['upcoming', 'ongoing'] },
    ...visibilityFilter
  };

  // Hide events owned by blocked vendors
  const blockedVendorIds = await getBlockedVendorUserIds();
  if (blockedVendorIds.length > 0) (filter as any).vendorId = { $nin: blockedVendorIds };

  const events = await Event.find(filter)
    .sort({ startDate: 1 })
    .skip(skip)
    .limit(limitNum)
    .lean();

  const total = await Event.countDocuments(filter);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: `Events in ${city} retrieved successfully`,
    data: events,
    meta: {
      page: pageNum,
      limit: limitNum,
      total,
      totalPages: Math.ceil(total / limitNum)
    }
  });
});

// Get best events this week (sorted by ticket sales)
const getBestEventsThisWeek = catchAsync(async (req: Request, res: Response) => {
  const { page = 1, limit = 10 } = req.query;

  const pageNum = parseInt(page as string);
  const limitNum = parseInt(limit as string);
  const skip = (pageNum - 1) * limitNum;

  const now = new Date();
  const startOfWeek = new Date(now.setDate(now.getDate() - now.getDay()));
  startOfWeek.setHours(0, 0, 0, 0);
  const endOfWeek = new Date(startOfWeek);
  endOfWeek.setDate(endOfWeek.getDate() + 7);

  const visibilityFilter = {
    $or: [
      { isScheduled: { $ne: true } },
      {
        isScheduled: true,
        $and: [
          { $or: [{ visibleFrom: null }, { visibleFrom: { $lte: now } }] },
          { $or: [{ visibleUntil: null }, { visibleUntil: { $gt: now } }] }
        ]
      }
    ]
  };

  const filter = {
    isActive: true,
    status: { $in: ['upcoming', 'ongoing'] },
    startDate: { $gte: new Date(), $lte: endOfWeek },
    ...visibilityFilter
  };

  // Hide events owned by blocked vendors
  const blockedVendorIds = await getBlockedVendorUserIds();
  if (blockedVendorIds.length > 0) (filter as any).vendorId = { $nin: blockedVendorIds };

  const events = await Event.find(filter)
    .sort({ totalTicketsSold: -1 })
    .skip(skip)
    .limit(limitNum)
    .populate('categoryId', 'name image')
    .lean();

  const total = await Event.countDocuments(filter);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: 'Best events this week retrieved successfully',
    data: events,
    meta: {
      page: pageNum,
      limit: limitNum,
      total,
      totalPages: Math.ceil(total / limitNum)
    }
  });
});

// Get events by category ID
const getEventsByCategory = catchAsync(async (req: Request, res: Response) => {
  const { categoryId } = req.params;
  const { page = 1, limit = 10 } = req.query;

  const pageNum = parseInt(page as string);
  const limitNum = parseInt(limit as string);
  const skip = (pageNum - 1) * limitNum;

  const now = new Date();
  const visibilityFilter = {
    $or: [
      { isScheduled: { $ne: true } },
      {
        isScheduled: true,
        $and: [
          { $or: [{ visibleFrom: null }, { visibleFrom: { $lte: now } }] },
          { $or: [{ visibleUntil: null }, { visibleUntil: { $gt: now } }] }
        ]
      }
    ]
  };

  const filter = {
    categoryId,
    isActive: true,
    status: { $in: ['upcoming', 'ongoing'] },
    ...visibilityFilter
  };

  // Hide events owned by blocked vendors
  const blockedVendorIds = await getBlockedVendorUserIds();
  if (blockedVendorIds.length > 0) (filter as any).vendorId = { $nin: blockedVendorIds };

  const events = await Event.find(filter)
    .sort({ startDate: 1 })
    .skip(skip)
    .limit(limitNum)
    .populate('categoryId', 'name image')
    .lean();

  const total = await Event.countDocuments(filter);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: 'Events by category retrieved successfully',
    data: events,
    meta: {
      page: pageNum,
      limit: limitNum,
      total,
      totalPages: Math.ceil(total / limitNum)
    }
  });
});

// Get events by language
const getEventsByLanguage = catchAsync(async (req: Request, res: Response) => {
  const { eventLanguage } = req.params;
  const { page = 1, limit = 10 } = req.query;

  const pageNum = parseInt(page as string);
  const limitNum = parseInt(limit as string);
  const skip = (pageNum - 1) * limitNum;

  const now = new Date();
  const visibilityFilter = {
    $or: [
      { isScheduled: { $ne: true } },
      {
        isScheduled: true,
        $and: [
          { $or: [{ visibleFrom: null }, { visibleFrom: { $lte: now } }] },
          { $or: [{ visibleUntil: null }, { visibleUntil: { $gt: now } }] }
        ]
      }
    ]
  };

  const filter = {
    eventLanguage: { $regex: eventLanguage, $options: 'i' },
    isActive: true,
    status: { $in: ['upcoming', 'ongoing'] },
    ...visibilityFilter
  };

  // Hide events owned by blocked vendors
  const blockedVendorIds = await getBlockedVendorUserIds();
  if (blockedVendorIds.length > 0) (filter as any).vendorId = { $nin: blockedVendorIds };

  const events = await Event.find(filter)
    .sort({ startDate: 1 })
    .skip(skip)
    .limit(limitNum)
    .populate('categoryId', 'name image')
    .lean();

  const total = await Event.countDocuments(filter);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: `Events in ${eventLanguage} retrieved successfully`,
    data: events,
    meta: {
      page: pageNum,
      limit: limitNum,
      total,
      totalPages: Math.ceil(total / limitNum)
    }
  });
});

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
  getEventsByLanguage
};
