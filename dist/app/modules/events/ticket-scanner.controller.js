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
exports.getVendorScanLogs = exports.getScanStats = exports.getScanHistory = exports.validateTicket = exports.scannerLogout = exports.scannerLogin = exports.toggleScannerStatus = exports.deleteScannerAccess = exports.updateScannerAccess = exports.getScannerAccessById = exports.getVendorScannerAccounts = exports.createScannerAccess = void 0;
const jsonwebtoken_1 = __importDefault(require("jsonwebtoken"));
const ticket_scanner_model_1 = require("./ticket-scanner.model");
const event_booking_model_1 = require("./event-booking.model");
const events_model_1 = __importDefault(require("./events.model"));
const mongoose_1 = __importDefault(require("mongoose"));
const JWT_SECRET = process.env.JWT_SECRET || 'your-secret-key';
const SCANNER_TOKEN_EXPIRY = '24h';
// =============== Helpers ===============
// Normalize a date to UTC midnight - used to identify "the day" for a scan.
const toUtcDayStart = (d) => {
    const date = new Date(d);
    return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate(), 0, 0, 0, 0));
};
// Build the inclusive list of UTC-day-start Dates between start..end.
const enumerateEventDays = (startDate, endDate) => {
    const start = toUtcDayStart(startDate);
    const end = endDate ? toUtcDayStart(endDate) : start;
    const days = [];
    const cursor = new Date(start);
    let guard = 0;
    while (cursor.getTime() <= end.getTime() && guard < 60) {
        days.push(new Date(cursor));
        cursor.setUTCDate(cursor.getUTCDate() + 1);
        guard += 1;
    }
    return days;
};
// ============ SCANNER ACCESS CRUD (Vendor Management) ============
/**
 * Create a new scanner access account
 * Only vendors can create scanner access for their events
 */
const createScannerAccess = (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    var _a;
    try {
        const user = req.user;
        const vendorId = user === null || user === void 0 ? void 0 : user._id;
        const isAdmin = (user === null || user === void 0 ? void 0 : user.role) === 'admin';
        const { name, email, password, phone, allowedEvents, notes } = req.body;
        if (!vendorId) {
            return res.status(401).json({
                success: false,
                message: 'Unauthorized. Vendor authentication required.',
            });
        }
        // Check if email already exists
        const existingScanner = yield ticket_scanner_model_1.TicketScannerAccess.findOne({ email: email.toLowerCase() });
        if (existingScanner) {
            return res.status(400).json({
                success: false,
                message: 'A scanner account with this email already exists.',
            });
        }
        // Validate allowed events belong to this vendor (Event model uses vendorId, not createdBy)
        let resolvedVendorId = vendorId;
        if (allowedEvents && allowedEvents.length > 0) {
            const eventQuery = { _id: { $in: allowedEvents } };
            if (!isAdmin) {
                eventQuery.vendorId = vendorId;
            }
            const events = yield events_model_1.default.find(eventQuery);
            if (events.length !== allowedEvents.length) {
                return res.status(400).json({
                    success: false,
                    message: 'Some events do not belong to you or do not exist.',
                });
            }
            // For admin-created scanners, bind ownership to the event's vendor
            if (isAdmin && ((_a = events[0]) === null || _a === void 0 ? void 0 : _a.vendorId)) {
                resolvedVendorId = events[0].vendorId;
            }
        }
        const scannerAccess = new ticket_scanner_model_1.TicketScannerAccess({
            vendorId: resolvedVendorId,
            name,
            email: email.toLowerCase(),
            password,
            phone: phone || '',
            allowedEvents: allowedEvents || [],
            notes: notes || '',
            isActive: true,
        });
        yield scannerAccess.save();
        // Remove password from response
        const response = scannerAccess.toObject();
        delete response.password;
        return res.status(201).json({
            success: true,
            message: 'Scanner access created successfully.',
            data: response,
        });
    }
    catch (error) {
        console.error('Create scanner access error:', error);
        return res.status(500).json({
            success: false,
            message: error.message || 'Failed to create scanner access.',
        });
    }
});
exports.createScannerAccess = createScannerAccess;
/**
 * Get all scanner access accounts for a vendor
 */
const getVendorScannerAccounts = (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    var _a;
    try {
        const vendorId = (_a = req.user) === null || _a === void 0 ? void 0 : _a._id;
        const { page = 1, limit = 10, isActive, search } = req.query;
        if (!vendorId) {
            return res.status(401).json({
                success: false,
                message: 'Unauthorized.',
            });
        }
        const query = { vendorId };
        if (isActive !== undefined) {
            query.isActive = isActive === 'true';
        }
        if (search) {
            query.$or = [
                { name: { $regex: search, $options: 'i' } },
                { email: { $regex: search, $options: 'i' } },
            ];
        }
        const skip = (Number(page) - 1) * Number(limit);
        const [scanners, total] = yield Promise.all([
            ticket_scanner_model_1.TicketScannerAccess.find(query)
                .select('-password -scannerToken')
                .populate('allowedEvents', 'title startDate')
                .sort({ createdAt: -1 })
                .skip(skip)
                .limit(Number(limit)),
            ticket_scanner_model_1.TicketScannerAccess.countDocuments(query),
        ]);
        return res.status(200).json({
            success: true,
            data: scanners,
            pagination: {
                page: Number(page),
                limit: Number(limit),
                total,
                pages: Math.ceil(total / Number(limit)),
            },
        });
    }
    catch (error) {
        console.error('Get scanner accounts error:', error);
        return res.status(500).json({
            success: false,
            message: error.message || 'Failed to get scanner accounts.',
        });
    }
});
exports.getVendorScannerAccounts = getVendorScannerAccounts;
/**
 * Get single scanner access by ID
 */
const getScannerAccessById = (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    var _a;
    try {
        const vendorId = (_a = req.user) === null || _a === void 0 ? void 0 : _a._id;
        const { id } = req.params;
        const scanner = yield ticket_scanner_model_1.TicketScannerAccess.findOne({
            _id: id,
            vendorId,
        })
            .select('-password -scannerToken')
            .populate('allowedEvents', 'title startDate location');
        if (!scanner) {
            return res.status(404).json({
                success: false,
                message: 'Scanner access not found.',
            });
        }
        return res.status(200).json({
            success: true,
            data: scanner,
        });
    }
    catch (error) {
        console.error('Get scanner access error:', error);
        return res.status(500).json({
            success: false,
            message: error.message || 'Failed to get scanner access.',
        });
    }
});
exports.getScannerAccessById = getScannerAccessById;
/**
 * Update scanner access
 */
const updateScannerAccess = (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    try {
        const user = req.user;
        const vendorId = user === null || user === void 0 ? void 0 : user._id;
        const isAdmin = (user === null || user === void 0 ? void 0 : user.role) === 'admin';
        const { id } = req.params;
        const { name, phone, allowedEvents, notes, isActive, password } = req.body;
        const scannerQuery = { _id: id };
        if (!isAdmin) {
            scannerQuery.vendorId = vendorId;
        }
        const scanner = yield ticket_scanner_model_1.TicketScannerAccess.findOne(scannerQuery);
        if (!scanner) {
            return res.status(404).json({
                success: false,
                message: 'Scanner access not found.',
            });
        }
        // Validate allowed events if provided (Event model uses vendorId, not createdBy)
        if (allowedEvents && allowedEvents.length > 0) {
            const eventQuery = { _id: { $in: allowedEvents } };
            if (!isAdmin) {
                eventQuery.vendorId = vendorId;
            }
            const events = yield events_model_1.default.find(eventQuery);
            if (events.length !== allowedEvents.length) {
                return res.status(400).json({
                    success: false,
                    message: 'Some events do not belong to you or do not exist.',
                });
            }
        }
        // Update fields
        if (name !== undefined)
            scanner.name = name;
        if (phone !== undefined)
            scanner.phone = phone;
        if (allowedEvents !== undefined)
            scanner.allowedEvents = allowedEvents;
        if (notes !== undefined)
            scanner.notes = notes;
        if (isActive !== undefined)
            scanner.isActive = isActive;
        if (password)
            scanner.password = password; // Will be hashed by pre-save hook
        yield scanner.save();
        const response = scanner.toObject();
        delete response.password;
        delete response.scannerToken;
        return res.status(200).json({
            success: true,
            message: 'Scanner access updated successfully.',
            data: response,
        });
    }
    catch (error) {
        console.error('Update scanner access error:', error);
        return res.status(500).json({
            success: false,
            message: error.message || 'Failed to update scanner access.',
        });
    }
});
exports.updateScannerAccess = updateScannerAccess;
/**
 * Delete scanner access
 */
const deleteScannerAccess = (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    var _a;
    try {
        const vendorId = (_a = req.user) === null || _a === void 0 ? void 0 : _a._id;
        const { id } = req.params;
        const scanner = yield ticket_scanner_model_1.TicketScannerAccess.findOneAndDelete({ _id: id, vendorId });
        if (!scanner) {
            return res.status(404).json({
                success: false,
                message: 'Scanner access not found.',
            });
        }
        return res.status(200).json({
            success: true,
            message: 'Scanner access deleted successfully.',
        });
    }
    catch (error) {
        console.error('Delete scanner access error:', error);
        return res.status(500).json({
            success: false,
            message: error.message || 'Failed to delete scanner access.',
        });
    }
});
exports.deleteScannerAccess = deleteScannerAccess;
/**
 * Toggle scanner access status (activate/deactivate)
 */
const toggleScannerStatus = (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    var _a;
    try {
        const vendorId = (_a = req.user) === null || _a === void 0 ? void 0 : _a._id;
        const { id } = req.params;
        const scanner = yield ticket_scanner_model_1.TicketScannerAccess.findOne({ _id: id, vendorId });
        if (!scanner) {
            return res.status(404).json({
                success: false,
                message: 'Scanner access not found.',
            });
        }
        scanner.isActive = !scanner.isActive;
        // If deactivating, clear the token
        if (!scanner.isActive) {
            scanner.scannerToken = '';
            scanner.tokenExpiresAt = undefined;
        }
        yield scanner.save();
        return res.status(200).json({
            success: true,
            message: `Scanner access ${scanner.isActive ? 'activated' : 'deactivated'} successfully.`,
            data: { isActive: scanner.isActive },
        });
    }
    catch (error) {
        console.error('Toggle scanner status error:', error);
        return res.status(500).json({
            success: false,
            message: error.message || 'Failed to toggle scanner status.',
        });
    }
});
exports.toggleScannerStatus = toggleScannerStatus;
// ============ SCANNER LOGIN & AUTHENTICATION ============
/**
 * Scanner login - For Flutter app scanner login
 */
const scannerLogin = (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    try {
        const { email, password, deviceInfo } = req.body;
        if (!email || !password) {
            return res.status(400).json({
                success: false,
                message: 'Email and password are required.',
            });
        }
        const scanner = yield ticket_scanner_model_1.TicketScannerAccess.findOne({
            email: email.toLowerCase()
        }).populate('vendorId', 'name email');
        if (!scanner) {
            return res.status(401).json({
                success: false,
                message: 'Invalid credentials.',
            });
        }
        if (!scanner.isActive) {
            return res.status(403).json({
                success: false,
                message: 'This scanner account has been deactivated. Please contact the vendor.',
            });
        }
        const isMatch = yield scanner.comparePassword(password);
        if (!isMatch) {
            return res.status(401).json({
                success: false,
                message: 'Invalid credentials.',
            });
        }
        // Generate scanner token
        const token = jsonwebtoken_1.default.sign({
            scannerId: scanner._id,
            vendorId: scanner.vendorId,
            type: 'scanner',
        }, JWT_SECRET, { expiresIn: SCANNER_TOKEN_EXPIRY });
        // Update scanner record
        scanner.scannerToken = token;
        scanner.tokenExpiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24 hours
        scanner.lastLoginAt = new Date();
        scanner.deviceInfo = deviceInfo || '';
        yield scanner.save();
        // Get allowed events with details
        let allowedEventsData = [];
        if (scanner.allowedEvents.length > 0) {
            allowedEventsData = yield events_model_1.default.find({
                _id: { $in: scanner.allowedEvents },
            }).select('title startDate endDate location posterImage');
        }
        else {
            // If no specific events, get all vendor's active events
            allowedEventsData = yield events_model_1.default.find({
                vendorId: scanner.vendorId,
                isActive: true,
                status: { $in: ['upcoming', 'ongoing'] },
            }).select('title startDate endDate location posterImage');
        }
        return res.status(200).json({
            success: true,
            message: 'Login successful.',
            token,
            data: {
                _id: scanner._id,
                name: scanner.name,
                email: scanner.email,
                vendorId: scanner.vendorId,
                totalScans: scanner.totalScans,
                allowedEvents: allowedEventsData,
                accountType: 'scanner',
            },
        });
    }
    catch (error) {
        console.error('Scanner login error:', error);
        return res.status(500).json({
            success: false,
            message: error.message || 'Login failed.',
        });
    }
});
exports.scannerLogin = scannerLogin;
/**
 * Scanner logout
 */
const scannerLogout = (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    var _a;
    try {
        const scannerId = (_a = req.scanner) === null || _a === void 0 ? void 0 : _a._id;
        if (scannerId) {
            yield ticket_scanner_model_1.TicketScannerAccess.findByIdAndUpdate(scannerId, {
                scannerToken: '',
                tokenExpiresAt: null,
            });
        }
        return res.status(200).json({
            success: true,
            message: 'Logged out successfully.',
        });
    }
    catch (error) {
        console.error('Scanner logout error:', error);
        return res.status(500).json({
            success: false,
            message: 'Logout failed.',
        });
    }
});
exports.scannerLogout = scannerLogout;
// ============ TICKET VALIDATION ============
/**
 * Resolve a scanned code to an EventETicket.
 * Supported inputs (what the app / QR / barcode may send):
 * - bookingReference  e.g. EBKMS39X70NA3CBWH  (shown on frontend barcode)
 * - ticketNumber      e.g. ETK...
 * - ticketScannerId   e.g. SCAN...
 * - QR JSON payload containing any of the above / bookingId
 */
const populateTicketBooking = {
    path: 'bookingId',
    populate: [
        { path: 'eventId', select: 'title startDate endDate location vendorId posterImage' },
        { path: 'userId', select: 'name email phone' },
    ],
};
const findTicketByScanCode = (rawCode) => __awaiter(void 0, void 0, void 0, function* () {
    const code = String(rawCode || '').trim();
    if (!code)
        return null;
    // If Flutter/scanner returns the full QR JSON string, extract identifiers from it
    let parsedIds = {};
    if (code.startsWith('{')) {
        try {
            const parsed = JSON.parse(code);
            parsedIds = {
                ticketScannerId: parsed.ticketScannerId || parsed.scannerId,
                ticketNumber: parsed.ticketNumber,
                bookingId: parsed.bookingId,
                bookingReference: parsed.bookingReference,
            };
        }
        catch (_a) {
            // not JSON — treat as plain code
        }
    }
    const candidates = [
        code,
        code.toUpperCase(),
        parsedIds.ticketScannerId,
        parsedIds.ticketNumber,
        parsedIds.bookingReference,
    ].filter(Boolean);
    // 1) Direct e-ticket match (scanner id / ticket number)
    let ticket = yield event_booking_model_1.EventETicket.findOne({
        $or: [
            { ticketScannerId: { $in: candidates } },
            { ticketNumber: { $in: candidates } },
        ],
    }).populate(populateTicketBooking);
    if (ticket)
        return ticket;
    // 2) QR may embed bookingId
    if (parsedIds.bookingId && mongoose_1.default.Types.ObjectId.isValid(parsedIds.bookingId)) {
        ticket = yield event_booking_model_1.EventETicket.findOne({
            bookingId: parsedIds.bookingId,
            isUsed: false,
        })
            .sort({ createdAt: 1 })
            .populate(populateTicketBooking);
        if (!ticket) {
            ticket = yield event_booking_model_1.EventETicket.findOne({ bookingId: parsedIds.bookingId })
                .sort({ createdAt: 1 })
                .populate(populateTicketBooking);
        }
        if (ticket)
            return ticket;
    }
    // 3) Frontend barcode uses EventBooking.bookingReference (EBK...)
    const booking = yield event_booking_model_1.EventBooking.findOne({
        bookingReference: { $in: candidates },
    }).select('_id bookingReference');
    if (!booking)
        return null;
    // Prefer an unused ticket for multi-quantity bookings; fall back to any ticket
    ticket = yield event_booking_model_1.EventETicket.findOne({
        bookingId: booking._id,
        isUsed: false,
    })
        .sort({ createdAt: 1 })
        .populate(populateTicketBooking);
    if (!ticket) {
        ticket = yield event_booking_model_1.EventETicket.findOne({ bookingId: booking._id })
            .sort({ createdAt: 1 })
            .populate(populateTicketBooking);
    }
    return ticket;
});
/**
 * Validate a ticket by scanning barcode/QR code
 * Accepts bookingReference (EBK...), ticketNumber (ETK...), ticketScannerId (SCAN...),
 * or QR JSON containing those fields.
 */
const validateTicket = (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    var _a, _b, _c;
    try {
        const scanner = req.scanner;
        const { bookingReference, deviceInfo, location } = req.body;
        if (!scanner) {
            return res.status(401).json({
                success: false,
                message: 'Scanner authentication required.',
            });
        }
        if (!bookingReference) {
            return res.status(400).json({
                success: false,
                message: 'Booking reference is required.',
            });
        }
        const scannedCode = String(bookingReference).trim();
        const ticket = yield findTicketByScanCode(scannedCode);
        // Create scan log entry
        const createScanLog = (result, message, ticketDetails, eventId) => __awaiter(void 0, void 0, void 0, function* () {
            const booking = ticket === null || ticket === void 0 ? void 0 : ticket.bookingId;
            const scanLog = new ticket_scanner_model_1.TicketScanLog({
                scannerId: scanner._id,
                ticketId: ticket === null || ticket === void 0 ? void 0 : ticket._id,
                bookingReference: (booking === null || booking === void 0 ? void 0 : booking.bookingReference) || scannedCode,
                eventId,
                scanResult: result,
                scanMessage: message,
                ticketDetails,
                location: location || {},
                deviceInfo: deviceInfo || '',
            });
            yield scanLog.save();
            // Update scanner stats
            scanner.lastScanAt = new Date();
            scanner.totalScans += 1;
            yield scanner.save();
        });
        // Ticket not found
        if (!ticket) {
            const bookingOnly = yield event_booking_model_1.EventBooking.findOne({
                bookingReference: { $in: [scannedCode, scannedCode.toUpperCase()] },
            }).select('_id bookingReference paymentStatus bookingStatus');
            yield createScanLog('not_found', bookingOnly
                ? `Booking ${bookingOnly.bookingReference} found but no e-ticket was generated.`
                : 'Ticket not found in the system.');
            return res.status(404).json({
                success: false,
                scanResult: 'not_found',
                message: bookingOnly
                    ? 'Booking found, but no e-ticket exists for it yet. Ensure payment completed successfully.'
                    : 'Ticket not found. Please check the booking reference.',
            });
        }
        // Booking missing / broken populate
        if (!ticket.bookingId) {
            yield createScanLog('invalid', 'Ticket has no linked booking.');
            return res.status(400).json({
                success: false,
                scanResult: 'invalid',
                message: 'Ticket booking record is missing.',
            });
        }
        const booking = ticket.bookingId;
        const event = booking === null || booking === void 0 ? void 0 : booking.eventId;
        const customer = booking === null || booking === void 0 ? void 0 : booking.userId;
        // Check if this scanner is allowed to scan this event's tickets
        const eventVendorId = (_a = event === null || event === void 0 ? void 0 : event.vendorId) === null || _a === void 0 ? void 0 : _a.toString();
        const scannerVendorId = scanner.vendorId.toString();
        // Verify the event belongs to scanner's vendor
        if (eventVendorId !== scannerVendorId) {
            yield createScanLog('wrong_event', 'This ticket belongs to a different vendor.', {
                eventName: event === null || event === void 0 ? void 0 : event.title,
            }, event === null || event === void 0 ? void 0 : event._id);
            return res.status(403).json({
                success: false,
                scanResult: 'wrong_event',
                message: 'You are not authorized to scan tickets for this event.',
            });
        }
        // If scanner has specific allowed events, check if this event is in the list
        if (scanner.allowedEvents.length > 0) {
            const isAllowed = scanner.allowedEvents.some((allowedId) => { var _a; return allowedId.toString() === ((_a = event === null || event === void 0 ? void 0 : event._id) === null || _a === void 0 ? void 0 : _a.toString()); });
            if (!isAllowed) {
                yield createScanLog('wrong_event', 'Scanner not authorized for this specific event.', {
                    eventName: event === null || event === void 0 ? void 0 : event.title,
                }, event === null || event === void 0 ? void 0 : event._id);
                return res.status(403).json({
                    success: false,
                    scanResult: 'wrong_event',
                    message: 'You are not authorized to scan tickets for this specific event.',
                });
            }
        }
        // Check booking status
        if ((booking === null || booking === void 0 ? void 0 : booking.bookingStatus) !== 'confirmed') {
            yield createScanLog('invalid', `Booking status is ${booking === null || booking === void 0 ? void 0 : booking.bookingStatus}`, {
                customerName: customer === null || customer === void 0 ? void 0 : customer.name,
                eventName: event === null || event === void 0 ? void 0 : event.title,
            }, event === null || event === void 0 ? void 0 : event._id);
            return res.status(400).json({
                success: false,
                scanResult: 'invalid',
                message: `This booking is ${booking === null || booking === void 0 ? void 0 : booking.bookingStatus}. Entry not allowed.`,
            });
        }
        // ===========================================================
        // EVENT PASS — multi-day scan logic
        // A pass can be scanned ONCE PER EVENT DAY for the duration of
        // the event. We track each day's scan in `passUsageHistory` and
        // only flip `isUsed = true` when every event day has been scanned.
        // ===========================================================
        if ((booking === null || booking === void 0 ? void 0 : booking.bookingType) === 'pass') {
            const eventDays = enumerateEventDays(event === null || event === void 0 ? void 0 : event.startDate, event === null || event === void 0 ? void 0 : event.endDate);
            const todayKey = toUtcDayStart(new Date()).getTime();
            // Pre-scan window: 2 hours before first day, end of last day + 4 hours
            const firstDayStart = eventDays[0];
            const lastDayStart = eventDays[eventDays.length - 1] || firstDayStart;
            const entryStartTime = new Date(firstDayStart.getTime() - 2 * 60 * 60 * 1000);
            const entryEndTime = new Date(lastDayStart.getTime() + 28 * 60 * 60 * 1000);
            const now = new Date();
            // The day this scan corresponds to. If scanned outside the event window
            // we still log it but report as expired / not yet active.
            let scanDay = eventDays.find((d) => d.getTime() === todayKey) || null;
            if (!scanDay) {
                if (now < entryStartTime) {
                    yield createScanLog('invalid', 'Pass scanned before the event has started.', {
                        customerName: customer === null || customer === void 0 ? void 0 : customer.name,
                        eventName: event === null || event === void 0 ? void 0 : event.title,
                        eventDate: event === null || event === void 0 ? void 0 : event.startDate,
                        ticketType: (booking === null || booking === void 0 ? void 0 : booking.eventPass) || (booking === null || booking === void 0 ? void 0 : booking.seatType),
                    }, event === null || event === void 0 ? void 0 : event._id);
                    return res.status(400).json({
                        success: false,
                        scanResult: 'invalid',
                        message: 'This event has not started yet.',
                    });
                }
                if (now > entryEndTime) {
                    yield createScanLog('expired', 'Pass scanned after the event has ended.', {
                        customerName: customer === null || customer === void 0 ? void 0 : customer.name,
                        eventName: event === null || event === void 0 ? void 0 : event.title,
                        eventDate: event === null || event === void 0 ? void 0 : event.startDate,
                        ticketType: (booking === null || booking === void 0 ? void 0 : booking.eventPass) || (booking === null || booking === void 0 ? void 0 : booking.seatType),
                    }, event === null || event === void 0 ? void 0 : event._id);
                    return res.status(400).json({
                        success: false,
                        scanResult: 'expired',
                        message: 'This pass has expired - the event has ended.',
                    });
                }
                // Outside an exact event day but within the buffer window: assign to nearest day.
                scanDay = eventDays.reduce((closest, d) => Math.abs(d.getTime() - now.getTime()) <
                    Math.abs(closest.getTime() - now.getTime())
                    ? d
                    : closest, firstDayStart);
            }
            const usageHistory = ticket.passUsageHistory || [];
            const alreadyScannedToday = usageHistory.some((u) => toUtcDayStart(u.dayDate).getTime() === scanDay.getTime());
            if (alreadyScannedToday) {
                const previous = usageHistory.find((u) => toUtcDayStart(u.dayDate).getTime() === scanDay.getTime());
                yield createScanLog('already_used', `Pass already scanned on ${scanDay.toDateString()}`, {
                    customerName: customer === null || customer === void 0 ? void 0 : customer.name,
                    eventName: event === null || event === void 0 ? void 0 : event.title,
                    eventDate: scanDay,
                    ticketType: (booking === null || booking === void 0 ? void 0 : booking.eventPass) || (booking === null || booking === void 0 ? void 0 : booking.seatType),
                }, event === null || event === void 0 ? void 0 : event._id);
                return res.status(400).json({
                    success: false,
                    scanResult: 'already_used',
                    message: 'This pass has already been scanned for today.',
                    usedAt: previous === null || previous === void 0 ? void 0 : previous.scannedAt,
                    ticketDetails: {
                        customerName: customer === null || customer === void 0 ? void 0 : customer.name,
                        eventName: event === null || event === void 0 ? void 0 : event.title,
                        quantity: ticket.quantity,
                        scanDay,
                        totalDays: eventDays.length,
                        daysScanned: usageHistory.length,
                    },
                });
            }
            // ✅ Valid pass scan for this day
            ticket.passUsageHistory = [
                ...usageHistory,
                {
                    dayDate: scanDay,
                    scannedAt: new Date(),
                    scannedBy: scanner._id,
                    scanLocation: (location === null || location === void 0 ? void 0 : location.address) || '',
                },
            ];
            // If the pass has been scanned for every event day, mark it fully used.
            if ((((_b = ticket.passUsageHistory) === null || _b === void 0 ? void 0 : _b.length) || 0) >= eventDays.length) {
                ticket.isUsed = true;
                ticket.usedAt = new Date();
                ticket.scannedBy = scanner._id;
                ticket.scanLocation = (location === null || location === void 0 ? void 0 : location.address) || '';
            }
            yield ticket.save();
            const dayIndex = eventDays.findIndex((d) => d.getTime() === scanDay.getTime()) + 1;
            const totalDays = eventDays.length;
            const daysScanned = ((_c = ticket.passUsageHistory) === null || _c === void 0 ? void 0 : _c.length) || 0;
            const daysRemaining = Math.max(0, totalDays - daysScanned);
            const passPerks = (booking === null || booking === void 0 ? void 0 : booking.passPerks) || {};
            const passDetails = {
                customerName: customer === null || customer === void 0 ? void 0 : customer.name,
                customerEmail: customer === null || customer === void 0 ? void 0 : customer.email,
                customerPhone: customer === null || customer === void 0 ? void 0 : customer.phone,
                ticketType: (booking === null || booking === void 0 ? void 0 : booking.eventPass) || (booking === null || booking === void 0 ? void 0 : booking.seatType),
                quantity: ticket.quantity,
                eventName: event === null || event === void 0 ? void 0 : event.title,
                eventDate: scanDay,
                eventLocation: event === null || event === void 0 ? void 0 : event.location,
                bookingType: 'pass',
                passDay: dayIndex,
                totalDays,
                daysScanned,
                daysRemaining,
                foodIncluded: !!passPerks.foodIncluded,
                parkingAvailable: !!passPerks.parkingAvailable,
            };
            yield createScanLog('valid', `Pass validated for day ${dayIndex} of ${totalDays}.`, passDetails, event === null || event === void 0 ? void 0 : event._id);
            return res.status(200).json({
                success: true,
                scanResult: 'valid',
                message: `Entry allowed - Day ${dayIndex} of ${totalDays}.`,
                data: {
                    ticketNumber: ticket.ticketNumber,
                    bookingReference: booking === null || booking === void 0 ? void 0 : booking.bookingReference,
                    bookingType: 'pass',
                    customer: {
                        name: customer === null || customer === void 0 ? void 0 : customer.name,
                        email: customer === null || customer === void 0 ? void 0 : customer.email,
                        phone: customer === null || customer === void 0 ? void 0 : customer.phone,
                    },
                    event: {
                        title: event === null || event === void 0 ? void 0 : event.title,
                        date: scanDay,
                        startDate: event === null || event === void 0 ? void 0 : event.startDate,
                        endDate: event === null || event === void 0 ? void 0 : event.endDate,
                        location: event === null || event === void 0 ? void 0 : event.location,
                        posterImage: event === null || event === void 0 ? void 0 : event.posterImage,
                    },
                    ticket: {
                        type: (booking === null || booking === void 0 ? void 0 : booking.eventPass) || (booking === null || booking === void 0 ? void 0 : booking.seatType),
                        quantity: ticket.quantity,
                        amount: booking === null || booking === void 0 ? void 0 : booking.finalAmount,
                    },
                    pass: {
                        day: dayIndex,
                        totalDays,
                        daysScanned,
                        daysRemaining,
                        foodIncluded: !!passPerks.foodIncluded,
                        parkingAvailable: !!passPerks.parkingAvailable,
                        description: passPerks.description || '',
                        fullyUsed: ticket.isUsed,
                    },
                    validatedAt: new Date(),
                },
            });
        }
        // Check if ticket is already used
        if (ticket.isUsed) {
            yield createScanLog('already_used', `Ticket was already used at ${ticket.usedAt}`, {
                customerName: customer === null || customer === void 0 ? void 0 : customer.name,
                eventName: event === null || event === void 0 ? void 0 : event.title,
                eventDate: event === null || event === void 0 ? void 0 : event.startDate,
            }, event === null || event === void 0 ? void 0 : event._id);
            return res.status(400).json({
                success: false,
                scanResult: 'already_used',
                message: 'This ticket has already been used.',
                usedAt: ticket.usedAt,
                ticketDetails: {
                    customerName: customer === null || customer === void 0 ? void 0 : customer.name,
                    eventName: event === null || event === void 0 ? void 0 : event.title,
                    quantity: ticket.quantity,
                },
            });
        }
        // Check event date (optional - allow entry on event day)
        const eventStartDate = new Date(event === null || event === void 0 ? void 0 : event.startDate);
        const eventEndDate = (event === null || event === void 0 ? void 0 : event.endDate) ? new Date(event.endDate) : eventStartDate;
        const now = new Date();
        // Allow entry from event start date minus 2 hours to event end date plus 4 hours
        const entryStartTime = new Date(eventStartDate.getTime() - 2 * 60 * 60 * 1000);
        const entryEndTime = new Date(eventEndDate.getTime() + 4 * 60 * 60 * 1000);
        if (now < entryStartTime || now > entryEndTime) {
            // Just warn but still allow (vendor decision)
            console.log(`Ticket scanned outside event time window for event: ${event === null || event === void 0 ? void 0 : event.title}`);
        }
        // ✅ VALID TICKET - Mark as used
        ticket.isUsed = true;
        ticket.usedAt = new Date();
        ticket.scannedBy = scanner._id;
        ticket.scanLocation = (location === null || location === void 0 ? void 0 : location.address) || '';
        yield ticket.save();
        const ticketDetails = {
            customerName: customer === null || customer === void 0 ? void 0 : customer.name,
            customerEmail: customer === null || customer === void 0 ? void 0 : customer.email,
            customerPhone: customer === null || customer === void 0 ? void 0 : customer.phone,
            ticketType: booking === null || booking === void 0 ? void 0 : booking.seatType,
            quantity: ticket.quantity,
            eventName: event === null || event === void 0 ? void 0 : event.title,
            eventDate: event === null || event === void 0 ? void 0 : event.startDate,
            eventLocation: event === null || event === void 0 ? void 0 : event.location,
        };
        yield createScanLog('valid', 'Ticket validated successfully.', ticketDetails, event === null || event === void 0 ? void 0 : event._id);
        return res.status(200).json({
            success: true,
            scanResult: 'valid',
            message: 'Ticket validated successfully! Entry allowed.',
            data: {
                ticketNumber: ticket.ticketNumber,
                bookingReference: booking === null || booking === void 0 ? void 0 : booking.bookingReference,
                customer: {
                    name: customer === null || customer === void 0 ? void 0 : customer.name,
                    email: customer === null || customer === void 0 ? void 0 : customer.email,
                    phone: customer === null || customer === void 0 ? void 0 : customer.phone,
                },
                event: {
                    title: event === null || event === void 0 ? void 0 : event.title,
                    date: event === null || event === void 0 ? void 0 : event.startDate,
                    location: event === null || event === void 0 ? void 0 : event.location,
                    posterImage: event === null || event === void 0 ? void 0 : event.posterImage,
                },
                ticket: {
                    type: booking === null || booking === void 0 ? void 0 : booking.seatType,
                    quantity: ticket.quantity,
                    amount: booking === null || booking === void 0 ? void 0 : booking.finalAmount,
                },
                validatedAt: ticket.usedAt,
            },
        });
    }
    catch (error) {
        console.error('Validate ticket error:', error);
        return res.status(500).json({
            success: false,
            scanResult: 'error',
            message: error.message || 'Failed to validate ticket.',
        });
    }
});
exports.validateTicket = validateTicket;
/**
 * Get scan history for a scanner
 */
const getScanHistory = (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    try {
        const scanner = req.scanner;
        const { page = 1, limit = 20, eventId, scanResult } = req.query;
        if (!scanner) {
            return res.status(401).json({
                success: false,
                message: 'Scanner authentication required.',
            });
        }
        const query = { scannerId: scanner._id };
        if (eventId) {
            query.eventId = eventId;
        }
        if (scanResult) {
            query.scanResult = scanResult;
        }
        const skip = (Number(page) - 1) * Number(limit);
        const [logs, total] = yield Promise.all([
            ticket_scanner_model_1.TicketScanLog.find(query)
                .populate('eventId', 'title')
                .sort({ scannedAt: -1 })
                .skip(skip)
                .limit(Number(limit)),
            ticket_scanner_model_1.TicketScanLog.countDocuments(query),
        ]);
        return res.status(200).json({
            success: true,
            data: logs,
            pagination: {
                page: Number(page),
                limit: Number(limit),
                total,
                pages: Math.ceil(total / Number(limit)),
            },
        });
    }
    catch (error) {
        console.error('Get scan history error:', error);
        return res.status(500).json({
            success: false,
            message: error.message || 'Failed to get scan history.',
        });
    }
});
exports.getScanHistory = getScanHistory;
/**
 * Get scan statistics for a scanner
 */
const getScanStats = (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    try {
        const scanner = req.scanner;
        const { eventId } = req.query;
        if (!scanner) {
            return res.status(401).json({
                success: false,
                message: 'Scanner authentication required.',
            });
        }
        const matchQuery = { scannerId: scanner._id };
        if (eventId) {
            matchQuery.eventId = new mongoose_1.default.Types.ObjectId(eventId);
        }
        const stats = yield ticket_scanner_model_1.TicketScanLog.aggregate([
            { $match: matchQuery },
            {
                $group: {
                    _id: '$scanResult',
                    count: { $sum: 1 },
                },
            },
        ]);
        const todayStart = new Date();
        todayStart.setHours(0, 0, 0, 0);
        const todayStats = yield ticket_scanner_model_1.TicketScanLog.aggregate([
            {
                $match: Object.assign(Object.assign({}, matchQuery), { scannedAt: { $gte: todayStart } }),
            },
            {
                $group: {
                    _id: '$scanResult',
                    count: { $sum: 1 },
                },
            },
        ]);
        const formatStats = (statsArray) => {
            const result = {
                valid: 0,
                invalid: 0,
                already_used: 0,
                not_found: 0,
                wrong_event: 0,
                expired: 0,
                total: 0,
            };
            statsArray.forEach((stat) => {
                result[stat._id] = stat.count;
                result.total += stat.count;
            });
            return result;
        };
        return res.status(200).json({
            success: true,
            data: {
                allTime: formatStats(stats),
                today: formatStats(todayStats),
                scanner: {
                    name: scanner.name,
                    totalScans: scanner.totalScans,
                    lastScanAt: scanner.lastScanAt,
                },
            },
        });
    }
    catch (error) {
        console.error('Get scan stats error:', error);
        return res.status(500).json({
            success: false,
            message: error.message || 'Failed to get scan statistics.',
        });
    }
});
exports.getScanStats = getScanStats;
/**
 * Get vendor's scan logs (for admin panel)
 */
const getVendorScanLogs = (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    var _a;
    try {
        const vendorId = (_a = req.user) === null || _a === void 0 ? void 0 : _a._id;
        const { page = 1, limit = 20, scannerId, eventId, scanResult } = req.query;
        if (!vendorId) {
            return res.status(401).json({
                success: false,
                message: 'Unauthorized.',
            });
        }
        // Get all scanner IDs for this vendor
        const scannerIds = yield ticket_scanner_model_1.TicketScannerAccess.find({ vendorId }).distinct('_id');
        const query = { scannerId: { $in: scannerIds } };
        if (scannerId) {
            query.scannerId = scannerId;
        }
        if (eventId) {
            query.eventId = eventId;
        }
        if (scanResult) {
            query.scanResult = scanResult;
        }
        const skip = (Number(page) - 1) * Number(limit);
        const [logs, total] = yield Promise.all([
            ticket_scanner_model_1.TicketScanLog.find(query)
                .populate('scannerId', 'name email')
                .populate('eventId', 'title')
                .sort({ scannedAt: -1 })
                .skip(skip)
                .limit(Number(limit)),
            ticket_scanner_model_1.TicketScanLog.countDocuments(query),
        ]);
        return res.status(200).json({
            success: true,
            data: logs,
            pagination: {
                page: Number(page),
                limit: Number(limit),
                total,
                pages: Math.ceil(total / Number(limit)),
            },
        });
    }
    catch (error) {
        console.error('Get vendor scan logs error:', error);
        return res.status(500).json({
            success: false,
            message: error.message || 'Failed to get scan logs.',
        });
    }
});
exports.getVendorScanLogs = getVendorScanLogs;
