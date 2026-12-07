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
exports.buildEventBookingSnapshot = exports.resolveAttendanceDate = exports.EventBookingController = void 0;
const http_status_1 = __importDefault(require("http-status"));
const mongoose_1 = __importDefault(require("mongoose"));
const qrcode_1 = __importDefault(require("qrcode"));
const events_model_1 = __importDefault(require("./events.model"));
const catchAsync_1 = require("../../utils/catchAsync");
const sendResponse_1 = require("../../utils/sendResponse");
const event_booking_model_1 = require("./event-booking.model");
// Generate unique booking reference
const generateBookingReference = () => {
    const timestamp = Date.now().toString(36);
    const randomStr = Math.random().toString(36).substring(2, 8);
    return `EBK${timestamp}${randomStr}`.toUpperCase();
};
// Generate unique ticket number
const generateTicketNumber = () => {
    const timestamp = Date.now().toString(36);
    const randomStr = Math.random().toString(36).substring(2, 6);
    return `ETK${timestamp}${randomStr}`.toUpperCase();
};
// Generate unique ticket scanner ID (for QR code scanning)
const generateTicketScannerId = () => {
    const timestamp = Date.now().toString(36);
    const randomStr = Math.random().toString(36).substring(2, 10);
    const checksum = Math.random().toString(36).substring(2, 4);
    return `SCAN${timestamp}${randomStr}${checksum}`.toUpperCase();
};
const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// Snapshot key event fields so deleted events retain title & metadata on bookings.
const buildEventBookingSnapshot = (event) => {
    if (!event)
        return {};
    const title = String(event.title || '').trim();
    const loc = event.location || {};
    return {
        vendorId: event.vendorId ? new mongoose_1.default.Types.ObjectId(String(event.vendorId)) : null,
        eventTitle: title,
        eventSnapshot: {
            title,
            posterImage: String(event.posterImage || ''),
            startDate: event.startDate || null,
            endDate: event.endDate || null,
            startTime: String(event.startTime || ''),
            venueName: String(loc.venueName || ''),
            city: String(loc.city || ''),
            address: String(loc.address || ''),
        },
    };
};
exports.buildEventBookingSnapshot = buildEventBookingSnapshot;
// Normalize returned bookings so UI can rely on eventTitle / eventSnapshot even if eventId was deleted.
const enrichBookingWithEventFallback = (booking) => {
    if (!booking)
        return booking;
    const rawEvent = booking.eventId;
    const isLiveEvent = typeof rawEvent === 'object' && rawEvent !== null && Boolean(rawEvent._id || rawEvent.title);
    const snapshot = booking.eventSnapshot || {};
    const loc = isLiveEvent ? rawEvent.location || {} : {};
    const resolvedTitle = isLiveEvent
        ? String(rawEvent.title || booking.eventTitle || snapshot.title || '').trim()
        : String(booking.eventTitle || snapshot.title || '').trim();
    return Object.assign(Object.assign({}, booking), { eventTitle: resolvedTitle, eventSnapshot: {
            title: resolvedTitle,
            posterImage: String((isLiveEvent ? rawEvent.posterImage : '') || snapshot.posterImage || ''),
            startDate: (isLiveEvent ? rawEvent.startDate : null) || snapshot.startDate || null,
            endDate: (isLiveEvent ? rawEvent.endDate : null) || snapshot.endDate || null,
            startTime: String((isLiveEvent ? rawEvent.startTime : '') || snapshot.startTime || ''),
            venueName: String(loc.venueName || snapshot.venueName || ''),
            city: String(loc.city || snapshot.city || ''),
            address: String(loc.address || snapshot.address || ''),
        }, isEventDeleted: !isLiveEvent });
};
const isBookingOwnedByVendor = (booking, vendorUserId) => __awaiter(void 0, void 0, void 0, function* () {
    var _a, _b;
    const uid = String(vendorUserId);
    if ((booking === null || booking === void 0 ? void 0 : booking.vendorId) && String(booking.vendorId) === uid)
        return true;
    const populatedVendor = (_a = booking === null || booking === void 0 ? void 0 : booking.eventId) === null || _a === void 0 ? void 0 : _a.vendorId;
    if (populatedVendor && String(populatedVendor) === uid)
        return true;
    if (booking === null || booking === void 0 ? void 0 : booking.eventId) {
        const eventIdVal = ((_b = booking.eventId) === null || _b === void 0 ? void 0 : _b._id) || booking.eventId;
        const ev = yield events_model_1.default.findById(eventIdVal).select('vendorId').lean();
        if (ev && ev.vendorId && String(ev.vendorId) === uid)
            return true;
    }
    return false;
});
// Validate attendance date falls within the event's running window (start → end)
// Returns a normalized Date (set to midnight UTC of the chosen day) or null.
const resolveAttendanceDate = (attendanceDate, event) => {
    // Helper to strip time portion
    const toDayStart = (d) => {
        const copy = new Date(d);
        copy.setHours(0, 0, 0, 0);
        return copy;
    };
    const eventStart = toDayStart(new Date(event.startDate));
    const eventEnd = event.endDate ? toDayStart(new Date(event.endDate)) : eventStart;
    // If no attendance date provided, default to event start date
    if (!attendanceDate) {
        return { valid: true, value: eventStart };
    }
    const parsed = new Date(attendanceDate);
    if (isNaN(parsed.getTime())) {
        return { valid: false, value: null, message: 'Invalid attendance date' };
    }
    const attendDay = toDayStart(parsed);
    if (attendDay.getTime() < eventStart.getTime() || attendDay.getTime() > eventEnd.getTime()) {
        return {
            valid: false,
            value: null,
            message: 'Attendance date must be within the event duration',
        };
    }
    return { valid: true, value: attendDay };
};
exports.resolveAttendanceDate = resolveAttendanceDate;
// Create event ticket booking with seat type selection
const createEventBooking = (0, catchAsync_1.catchAsync)((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const { id: eventId } = req.params;
    const { userId, quantity, bookingType = 'ticket', seatType = 'Normal', eventPass, eventCategory = 'Ticket Booking', attendanceDate, bookingFee = 0, taxAmount = 0, discountAmount = 0, paymentMethod = 'card', customerDetails } = req.body;
    const event = yield events_model_1.default.findById(eventId);
    if (!event || !event.isActive || !['upcoming', 'ongoing'].includes(event.status)) {
        return (0, sendResponse_1.sendResponse)(res, {
            statusCode: http_status_1.default.NOT_FOUND,
            success: false,
            message: 'Event not available for booking',
            data: null,
        });
    }
    // Validate attendance date for multi-day events (only for regular tickets)
    const attendance = resolveAttendanceDate(attendanceDate, {
        startDate: event.startDate,
        endDate: event.endDate,
    });
    if (!attendance.valid) {
        return (0, sendResponse_1.sendResponse)(res, {
            statusCode: http_status_1.default.BAD_REQUEST,
            success: false,
            message: attendance.message || 'Invalid attendance date',
            data: null,
        });
    }
    // Check max tickets per person
    if (quantity > event.maxTicketsPerPerson) {
        return (0, sendResponse_1.sendResponse)(res, {
            statusCode: http_status_1.default.BAD_REQUEST,
            success: false,
            message: `Maximum ${event.maxTicketsPerPerson} tickets allowed per person`,
            data: null,
        });
    }
    let unitPrice = event.ticketPrice;
    let updateQuery = { $inc: { availableSeats: -quantity, totalTicketsSold: quantity } };
    let resolvedPass = null;
    // === EVENT PASS BOOKING ===
    if (bookingType === 'pass') {
        if (!eventPass) {
            return (0, sendResponse_1.sendResponse)(res, {
                statusCode: http_status_1.default.BAD_REQUEST,
                success: false,
                message: 'Event pass is required for pass booking',
                data: null,
            });
        }
        if (!event.eventPasses || event.eventPasses.length === 0) {
            return (0, sendResponse_1.sendResponse)(res, {
                statusCode: http_status_1.default.BAD_REQUEST,
                success: false,
                message: 'This event does not offer passes',
                data: null,
            });
        }
        const selectedPass = event.eventPasses.find((p) => p.name.toLowerCase() === eventPass.toLowerCase());
        if (!selectedPass) {
            return (0, sendResponse_1.sendResponse)(res, {
                statusCode: http_status_1.default.BAD_REQUEST,
                success: false,
                message: `Event pass "${eventPass}" not found for this event`,
                data: null,
            });
        }
        if (quantity > (selectedPass.maxPassesPerPerson || 5)) {
            return (0, sendResponse_1.sendResponse)(res, {
                statusCode: http_status_1.default.BAD_REQUEST,
                success: false,
                message: `Maximum ${selectedPass.maxPassesPerPerson || 5} ${eventPass} passes per person`,
                data: null,
            });
        }
        if (selectedPass.availablePasses < quantity) {
            return (0, sendResponse_1.sendResponse)(res, {
                statusCode: http_status_1.default.BAD_REQUEST,
                success: false,
                message: `Not enough ${eventPass} passes available`,
                data: null,
            });
        }
        unitPrice = selectedPass.price;
        resolvedPass = selectedPass;
        // Atomically decrement pass availability
        const updatedEvent = yield events_model_1.default.findOneAndUpdate({
            _id: eventId,
            'eventPasses.name': selectedPass.name,
            'eventPasses.availablePasses': { $gte: quantity },
        }, {
            $inc: {
                'eventPasses.$.availablePasses': -quantity,
                totalTicketsSold: quantity,
            },
        }, { new: true });
        if (!updatedEvent) {
            return (0, sendResponse_1.sendResponse)(res, {
                statusCode: http_status_1.default.BAD_REQUEST,
                success: false,
                message: 'Not enough passes available',
                data: null,
            });
        }
    }
    // === REGULAR TICKET BOOKING (seat type) ===
    else if (event.seatTypes && event.seatTypes.length > 0) {
        const selectedSeatType = event.seatTypes.find(st => st.name.toLowerCase() === seatType.toLowerCase());
        if (!selectedSeatType) {
            return (0, sendResponse_1.sendResponse)(res, {
                statusCode: http_status_1.default.BAD_REQUEST,
                success: false,
                message: `Seat type "${seatType}" not found for this event`,
                data: null,
            });
        }
        if (selectedSeatType.availableSeats < quantity) {
            return (0, sendResponse_1.sendResponse)(res, {
                statusCode: http_status_1.default.BAD_REQUEST,
                success: false,
                message: `Not enough ${seatType} seats available`,
                data: null,
            });
        }
        unitPrice = selectedSeatType.price;
        // Update the specific seat type's available seats
        const updatedEvent = yield events_model_1.default.findOneAndUpdate({
            _id: eventId,
            'seatTypes.name': seatType,
            'seatTypes.availableSeats': { $gte: quantity }
        }, {
            $inc: {
                'seatTypes.$.availableSeats': -quantity,
                availableSeats: -quantity,
                totalTicketsSold: quantity
            }
        }, { new: true });
        if (!updatedEvent) {
            return (0, sendResponse_1.sendResponse)(res, {
                statusCode: http_status_1.default.BAD_REQUEST,
                success: false,
                message: 'Not enough available tickets',
                data: null,
            });
        }
    }
    else {
        // Attempt atomic decrement of available seats (for events without seat types)
        const updatedEvent = yield events_model_1.default.findOneAndUpdate({ _id: eventId, availableSeats: { $gte: quantity } }, updateQuery, { new: true });
        if (!updatedEvent) {
            return (0, sendResponse_1.sendResponse)(res, {
                statusCode: http_status_1.default.BAD_REQUEST,
                success: false,
                message: 'Not enough available tickets',
                data: null,
            });
        }
    }
    const totalAmount = unitPrice * quantity;
    const finalAmount = totalAmount + bookingFee + taxAmount - discountAmount;
    const bookingData = Object.assign(Object.assign({ eventId: new mongoose_1.default.Types.ObjectId(eventId) }, buildEventBookingSnapshot(event)), { userId: new mongoose_1.default.Types.ObjectId(userId), bookingReference: generateBookingReference(), quantity,
        bookingType, seatType: bookingType === 'pass' ? (eventPass || 'Pass') : seatType, eventPass: bookingType === 'pass' ? eventPass : '', passPerks: bookingType === 'pass' && resolvedPass
            ? {
                foodIncluded: !!resolvedPass.foodIncluded,
                parkingAvailable: !!resolvedPass.parkingAvailable,
                description: resolvedPass.description || '',
            }
            : undefined, eventCategory, 
        // Passes cover all days, so attendance date is not meaningful; keep null.
        attendanceDate: bookingType === 'pass' ? null : attendance.value, unitPrice,
        totalAmount,
        bookingFee,
        taxAmount,
        discountAmount,
        finalAmount, paymentStatus: 'pending', bookingStatus: 'confirmed', paymentMethod, transactionId: '', bookedAt: new Date(), expiresAt: new Date(Date.now() + 15 * 60 * 1000), // 15 minutes from now
        customerDetails });
    const newBooking = yield event_booking_model_1.EventBooking.create(bookingData);
    return (0, sendResponse_1.sendResponse)(res, {
        statusCode: http_status_1.default.CREATED,
        success: true,
        message: 'Event booking created successfully',
        data: newBooking,
    });
}));
const getAllEventBookings = (0, catchAsync_1.catchAsync)((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const user = req.user;
    const { page = '1', limit = '10', userId, eventId, vendorId, search, paymentStatus, bookingStatus, startDate, endDate, sortBy = 'bookedAt', sortOrder = 'desc', } = req.query;
    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const limitNum = Math.min(100, Math.max(1, parseInt(limit, 10) || 10));
    const skip = (pageNum - 1) * limitNum;
    const filter = {};
    const andConditions = [];
    if (eventId && mongoose_1.default.Types.ObjectId.isValid(eventId)) {
        filter.eventId = new mongoose_1.default.Types.ObjectId(eventId);
    }
    if (paymentStatus)
        filter.paymentStatus = paymentStatus;
    if (bookingStatus)
        filter.bookingStatus = bookingStatus;
    const isVendorSelfBookingsQuery = Boolean(user && user.role === 'vendor' && userId && String(userId) === String(user._id));
    if (!user) {
        // Public calls are restricted strictly to customer ticket history queried by valid userId
        if (!userId || !mongoose_1.default.Types.ObjectId.isValid(userId)) {
            return (0, sendResponse_1.sendResponse)(res, {
                statusCode: http_status_1.default.UNAUTHORIZED,
                success: false,
                message: 'Authentication required',
                data: null,
            });
        }
        filter.userId = new mongoose_1.default.Types.ObjectId(userId);
    }
    else if (user.role === 'user' || isVendorSelfBookingsQuery) {
        filter.userId = new mongoose_1.default.Types.ObjectId(String(user._id));
    }
    else if (user.role === 'vendor') {
        // Vendors see only bookings for their own events (including deleted events owned by this vendor)
        const vendorEventIds = yield events_model_1.default.find({ vendorId: user._id }).distinct('_id');
        const vendorScopeOr = [{ vendorId: user._id }];
        if (vendorEventIds.length > 0) {
            vendorScopeOr.push({ eventId: { $in: vendorEventIds } });
        }
        andConditions.push({ $or: vendorScopeOr });
    }
    else {
        // Admin sees all platform vendor & admin bookings, with optional filters
        if (userId && mongoose_1.default.Types.ObjectId.isValid(userId)) {
            filter.userId = new mongoose_1.default.Types.ObjectId(userId);
        }
        if (vendorId && mongoose_1.default.Types.ObjectId.isValid(vendorId)) {
            const targetVendorId = new mongoose_1.default.Types.ObjectId(vendorId);
            const targetEventIds = yield events_model_1.default.find({ vendorId: targetVendorId }).distinct('_id');
            const scopeOr = [{ vendorId: targetVendorId }];
            if (targetEventIds.length > 0) {
                scopeOr.push({ eventId: { $in: targetEventIds } });
            }
            andConditions.push({ $or: scopeOr });
        }
    }
    const trimmedSearch = typeof search === 'string' ? search.trim() : '';
    if (trimmedSearch) {
        const regex = new RegExp(escapeRegex(trimmedSearch), 'i');
        const eventQuery = { title: regex };
        if ((user === null || user === void 0 ? void 0 : user.role) === 'vendor' && !isVendorSelfBookingsQuery) {
            eventQuery.vendorId = user._id;
        }
        const matchedEventIds = yield events_model_1.default.find(eventQuery).distinct('_id');
        const searchOr = [
            { bookingReference: regex },
            { eventTitle: regex },
            { 'eventSnapshot.title': regex },
            { 'customerDetails.name': regex },
            { 'customerDetails.email': regex },
            { 'customerDetails.phone': regex },
        ];
        if (matchedEventIds.length > 0) {
            searchOr.push({ eventId: { $in: matchedEventIds } });
        }
        andConditions.push({ $or: searchOr });
    }
    if (andConditions.length > 0) {
        filter.$and = andConditions;
    }
    if (startDate || endDate) {
        filter.bookedAt = {};
        if (startDate)
            filter.bookedAt.$gte = new Date(startDate);
        if (endDate)
            filter.bookedAt.$lte = new Date(endDate);
    }
    const allowedSortFields = new Set(['bookedAt', 'finalAmount', 'createdAt']);
    const safeSortBy = allowedSortFields.has(sortBy) ? sortBy : 'bookedAt';
    const sortOptions = {
        [safeSortBy]: sortOrder === 'asc' ? 1 : -1,
    };
    const total = yield event_booking_model_1.EventBooking.countDocuments(filter);
    const rawBookings = yield event_booking_model_1.EventBooking.find(filter)
        .populate('userId', 'name email phone')
        .populate('eventId', 'title posterImage startDate endDate startTime location ticketPrice eventPasses vendorId')
        .sort(sortOptions)
        .skip(skip)
        .limit(limitNum)
        .lean();
    // Attach matching e-ticket (for pass usage history & QR display) to each booking.
    const bookingIds = rawBookings.map((b) => b._id);
    const byBooking = new Map();
    if (bookingIds.length > 0) {
        const eTickets = yield event_booking_model_1.EventETicket.find({ bookingId: { $in: bookingIds } })
            .select('bookingId ticketNumber ticketScannerId qrCodeImageUrl isUsed usedAt passUsageHistory generatedAt')
            .lean();
        eTickets.forEach((t) => byBooking.set(String(t.bookingId), t));
    }
    const bookings = rawBookings.map((b) => (Object.assign(Object.assign({}, enrichBookingWithEventFallback(b)), { eTicket: byBooking.get(String(b._id)) || null })));
    const totalPages = total > 0 ? Math.ceil(total / limitNum) : 0;
    return (0, sendResponse_1.sendResponse)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: 'Event bookings retrieved successfully',
        data: bookings,
        meta: {
            page: pageNum,
            limit: limitNum,
            total,
            totalPages,
        },
    });
}));
const getEventBookingById = (0, catchAsync_1.catchAsync)((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    var _a, _b;
    const { id } = req.params;
    const user = req.user;
    const booking = yield event_booking_model_1.EventBooking.findById(id)
        .populate('userId', 'name email phone')
        .populate('eventId', 'title posterImage startDate endDate startTime location ticketPrice eventPasses vendorId');
    if (!booking) {
        return (0, sendResponse_1.sendResponse)(res, {
            statusCode: http_status_1.default.NOT_FOUND,
            success: false,
            message: 'Event booking not found',
            data: null,
        });
    }
    if (user && user.role === 'vendor') {
        const ownsEvent = yield isBookingOwnedByVendor(booking, user._id);
        const bookingUserId = String(((_a = booking.userId) === null || _a === void 0 ? void 0 : _a._id) || booking.userId || '');
        if (!ownsEvent && bookingUserId !== String(user._id)) {
            return (0, sendResponse_1.sendResponse)(res, {
                statusCode: http_status_1.default.FORBIDDEN,
                success: false,
                message: 'You do not have permission to access this booking',
                data: null,
            });
        }
    }
    else if (user && user.role === 'user') {
        const bookingUserId = String(((_b = booking.userId) === null || _b === void 0 ? void 0 : _b._id) || booking.userId || '');
        if (bookingUserId !== String(user._id)) {
            return (0, sendResponse_1.sendResponse)(res, {
                statusCode: http_status_1.default.FORBIDDEN,
                success: false,
                message: 'You do not have permission to access this booking',
                data: null,
            });
        }
    }
    return (0, sendResponse_1.sendResponse)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: 'Event booking retrieved successfully',
        data: enrichBookingWithEventFallback(booking.toObject()),
    });
}));
const processEventPayment = (0, catchAsync_1.catchAsync)((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const { id } = req.params; // booking id
    const paymentData = req.body;
    const booking = yield event_booking_model_1.EventBooking.findById(id);
    if (!booking) {
        return (0, sendResponse_1.sendResponse)(res, {
            statusCode: http_status_1.default.NOT_FOUND,
            success: false,
            message: 'Event booking not found',
            data: null,
        });
    }
    if (booking.paymentStatus === 'completed') {
        return (0, sendResponse_1.sendResponse)(res, {
            statusCode: http_status_1.default.BAD_REQUEST,
            success: false,
            message: 'Payment already completed',
            data: null,
        });
    }
    // Record transaction
    const transaction = yield event_booking_model_1.EventPaymentTransaction.create(Object.assign(Object.assign({ bookingId: id }, paymentData), { processedAt: new Date() }));
    // Update booking
    const updatedBooking = yield event_booking_model_1.EventBooking.findByIdAndUpdate(id, { paymentStatus: 'completed', transactionId: paymentData.gatewayTransactionId }, { new: true });
    // Generate e-ticket with scanner ID
    const ticketNumber = generateTicketNumber();
    const ticketScannerId = generateTicketScannerId();
    const qrData = JSON.stringify({
        ticketScannerId,
        bookingId: id,
        ticketNumber,
        eventId: booking.eventId,
        quantity: booking.quantity,
        seatType: booking.seatType,
        generatedAt: new Date(),
    });
    const qrCodeImageUrl = yield qrcode_1.default.toDataURL(qrData);
    const eTicket = yield event_booking_model_1.EventETicket.create({
        bookingId: id,
        ticketNumber,
        ticketScannerId,
        qrCodeData: qrData,
        qrCodeImageUrl,
        quantity: booking.quantity,
    });
    return (0, sendResponse_1.sendResponse)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: 'Event payment processed successfully',
        data: {
            booking: updatedBooking,
            transaction,
            eTicket,
        },
    });
}));
const cancelEventBooking = (0, catchAsync_1.catchAsync)((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const { id } = req.params;
    const user = req.user;
    const booking = yield event_booking_model_1.EventBooking.findById(id);
    if (!booking) {
        return (0, sendResponse_1.sendResponse)(res, {
            statusCode: http_status_1.default.NOT_FOUND,
            success: false,
            message: 'Event booking not found',
            data: null,
        });
    }
    if (user && user.role === 'vendor') {
        const ownsEvent = yield isBookingOwnedByVendor(booking, user._id);
        const bookingUserId = String(booking.userId || '');
        if (!ownsEvent && bookingUserId !== String(user._id)) {
            return (0, sendResponse_1.sendResponse)(res, {
                statusCode: http_status_1.default.FORBIDDEN,
                success: false,
                message: 'You do not have permission to cancel this booking',
                data: null,
            });
        }
    }
    else if (user && user.role === 'user') {
        if (String(booking.userId || '') !== String(user._id)) {
            return (0, sendResponse_1.sendResponse)(res, {
                statusCode: http_status_1.default.FORBIDDEN,
                success: false,
                message: 'You do not have permission to cancel this booking',
                data: null,
            });
        }
    }
    if (booking.bookingStatus === 'cancelled') {
        return (0, sendResponse_1.sendResponse)(res, {
            statusCode: http_status_1.default.BAD_REQUEST,
            success: false,
            message: 'Booking already cancelled',
            data: null,
        });
    }
    // Update booking status
    const updatedBooking = yield event_booking_model_1.EventBooking.findByIdAndUpdate(id, { bookingStatus: 'cancelled' }, { new: true });
    // Release tickets back to event availability
    if (booking.bookingType === 'pass' && booking.eventPass) {
        yield events_model_1.default.findOneAndUpdate({ _id: booking.eventId, 'eventPasses.name': booking.eventPass }, {
            $inc: {
                'eventPasses.$.availablePasses': booking.quantity,
                totalTicketsSold: -booking.quantity,
            },
        });
    }
    else {
        yield events_model_1.default.findByIdAndUpdate(booking.eventId, { $inc: { availableSeats: booking.quantity } });
    }
    return (0, sendResponse_1.sendResponse)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: 'Event booking cancelled successfully',
        data: updatedBooking,
    });
}));
const getEventETicket = (0, catchAsync_1.catchAsync)((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const { id } = req.params; // booking id
    const eTicket = yield event_booking_model_1.EventETicket.findOne({ bookingId: id })
        .populate({
        path: 'bookingId',
        populate: [
            { path: 'userId', select: 'name email phone' },
            { path: 'eventId', select: 'title posterImage startDate startTime location' },
        ],
    });
    if (!eTicket) {
        return (0, sendResponse_1.sendResponse)(res, {
            statusCode: http_status_1.default.NOT_FOUND,
            success: false,
            message: 'E-ticket not found',
            data: null,
        });
    }
    return (0, sendResponse_1.sendResponse)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: 'E-ticket retrieved successfully',
        data: eTicket,
    });
}));
// Validate/Scan ticket by scanner ID
const validateTicketByScannerId = (0, catchAsync_1.catchAsync)((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const { scannerId } = req.params;
    const { scannedBy, scanLocation } = req.body;
    const eTicket = yield event_booking_model_1.EventETicket.findOne({ ticketScannerId: scannerId })
        .populate({
        path: 'bookingId',
        populate: [
            { path: 'userId', select: 'name email phone' },
            { path: 'eventId', select: 'title posterImage startDate startTime endTime location status' },
        ],
    });
    if (!eTicket) {
        return (0, sendResponse_1.sendResponse)(res, {
            statusCode: http_status_1.default.NOT_FOUND,
            success: false,
            message: 'Invalid ticket - Ticket not found',
            data: null,
        });
    }
    // Check if ticket is already used
    if (eTicket.isUsed) {
        return (0, sendResponse_1.sendResponse)(res, {
            statusCode: http_status_1.default.BAD_REQUEST,
            success: false,
            message: 'Ticket already used',
            data: {
                ticketScannerId: eTicket.ticketScannerId,
                ticketNumber: eTicket.ticketNumber,
                usedAt: eTicket.usedAt,
                isUsed: true,
            },
        });
    }
    // Get booking details
    const booking = eTicket.bookingId;
    // Check if booking is valid
    if (booking.bookingStatus === 'cancelled') {
        return (0, sendResponse_1.sendResponse)(res, {
            statusCode: http_status_1.default.BAD_REQUEST,
            success: false,
            message: 'Ticket booking has been cancelled',
            data: null,
        });
    }
    if (booking.paymentStatus !== 'completed') {
        return (0, sendResponse_1.sendResponse)(res, {
            statusCode: http_status_1.default.BAD_REQUEST,
            success: false,
            message: 'Payment not completed for this ticket',
            data: null,
        });
    }
    // Check if event is valid
    const event = booking.eventId;
    if (!event || !['upcoming', 'ongoing'].includes(event.status)) {
        return (0, sendResponse_1.sendResponse)(res, {
            statusCode: http_status_1.default.BAD_REQUEST,
            success: false,
            message: 'Event is not active or has ended',
            data: null,
        });
    }
    // Mark ticket as used
    const updatedTicket = yield event_booking_model_1.EventETicket.findByIdAndUpdate(eTicket._id, {
        isUsed: true,
        usedAt: new Date(),
        scannedBy: scannedBy || null,
        scanLocation: scanLocation || '',
    }, { new: true }).populate({
        path: 'bookingId',
        populate: [
            { path: 'userId', select: 'name email phone' },
            { path: 'eventId', select: 'title posterImage startDate startTime endTime location' },
        ],
    });
    return (0, sendResponse_1.sendResponse)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: 'Ticket validated successfully - Entry allowed',
        data: {
            ticketScannerId: updatedTicket === null || updatedTicket === void 0 ? void 0 : updatedTicket.ticketScannerId,
            ticketNumber: updatedTicket === null || updatedTicket === void 0 ? void 0 : updatedTicket.ticketNumber,
            quantity: updatedTicket === null || updatedTicket === void 0 ? void 0 : updatedTicket.quantity,
            isUsed: true,
            usedAt: updatedTicket === null || updatedTicket === void 0 ? void 0 : updatedTicket.usedAt,
            booking: updatedTicket === null || updatedTicket === void 0 ? void 0 : updatedTicket.bookingId,
        },
    });
}));
// Check ticket status without marking as used
const checkTicketStatus = (0, catchAsync_1.catchAsync)((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const { scannerId } = req.params;
    const eTicket = yield event_booking_model_1.EventETicket.findOne({ ticketScannerId: scannerId })
        .populate({
        path: 'bookingId',
        populate: [
            { path: 'userId', select: 'name email phone' },
            { path: 'eventId', select: 'title posterImage startDate startTime endTime location status' },
        ],
    });
    if (!eTicket) {
        return (0, sendResponse_1.sendResponse)(res, {
            statusCode: http_status_1.default.NOT_FOUND,
            success: false,
            message: 'Ticket not found',
            data: null,
        });
    }
    return (0, sendResponse_1.sendResponse)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: 'Ticket status retrieved successfully',
        data: {
            ticketScannerId: eTicket.ticketScannerId,
            ticketNumber: eTicket.ticketNumber,
            quantity: eTicket.quantity,
            isUsed: eTicket.isUsed,
            usedAt: eTicket.usedAt,
            generatedAt: eTicket.generatedAt,
            booking: eTicket.bookingId,
        },
    });
}));
// Delete event booking
const deleteEventBooking = (0, catchAsync_1.catchAsync)((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const { id } = req.params;
    const user = req.user;
    const booking = yield event_booking_model_1.EventBooking.findById(id);
    if (!booking) {
        return (0, sendResponse_1.sendResponse)(res, {
            statusCode: http_status_1.default.NOT_FOUND,
            success: false,
            message: 'Event booking not found',
            data: null,
        });
    }
    if (user && user.role === 'vendor') {
        const ownsEvent = yield isBookingOwnedByVendor(booking, user._id);
        if (!ownsEvent) {
            return (0, sendResponse_1.sendResponse)(res, {
                statusCode: http_status_1.default.FORBIDDEN,
                success: false,
                message: 'You do not have permission to delete this booking',
                data: null,
            });
        }
    }
    // Delete associated e-tickets
    yield event_booking_model_1.EventETicket.deleteMany({ bookingId: id });
    // Delete associated transactions
    yield event_booking_model_1.EventPaymentTransaction.deleteMany({ bookingId: id });
    // Release seats back if booking was confirmed
    if (booking.bookingStatus === 'confirmed') {
        if (booking.bookingType === 'pass' && booking.eventPass) {
            yield events_model_1.default.findOneAndUpdate({ _id: booking.eventId, 'eventPasses.name': booking.eventPass }, {
                $inc: {
                    'eventPasses.$.availablePasses': booking.quantity,
                    totalTicketsSold: -booking.quantity,
                },
            });
        }
        else {
            yield events_model_1.default.findByIdAndUpdate(booking.eventId, {
                $inc: { availableSeats: booking.quantity, totalTicketsSold: -booking.quantity }
            });
        }
    }
    // Delete the booking
    yield event_booking_model_1.EventBooking.findByIdAndDelete(id);
    return (0, sendResponse_1.sendResponse)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: 'Event booking deleted successfully',
        data: null,
    });
}));
exports.EventBookingController = {
    createEventBooking,
    getAllEventBookings,
    getEventBookingById,
    processEventPayment,
    cancelEventBooking,
    getEventETicket,
    validateTicketByScannerId,
    checkTicketStatus,
    deleteEventBooking,
};
