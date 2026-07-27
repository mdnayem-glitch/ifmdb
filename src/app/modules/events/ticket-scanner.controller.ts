import { Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { TicketScannerAccess, TicketScanLog, ITicketScannerAccess } from './ticket-scanner.model';
import { EventBooking, EventETicket } from './event-booking.model';
import Event from './events.model';
import mongoose from 'mongoose';

const JWT_SECRET = process.env.JWT_SECRET || 'your-secret-key';
const SCANNER_TOKEN_EXPIRY = '24h';

// =============== Helpers ===============

// Normalize a date to UTC midnight - used to identify "the day" for a scan.
const toUtcDayStart = (d: Date | string): Date => {
  const date = new Date(d);
  return new Date(
    Date.UTC(
      date.getUTCFullYear(),
      date.getUTCMonth(),
      date.getUTCDate(),
      0,
      0,
      0,
      0,
    ),
  );
};

// Build the inclusive list of UTC-day-start Dates between start..end.
const enumerateEventDays = (startDate: Date | string, endDate?: Date | string | null) => {
  const start = toUtcDayStart(startDate);
  const end = endDate ? toUtcDayStart(endDate) : start;
  const days: Date[] = [];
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
export const createScannerAccess = async (req: Request, res: Response) => {
  try {
    const user = (req as any).user;
    const vendorId = user?._id;
    const isAdmin = user?.role === 'admin';
    const { name, email, password, phone, allowedEvents, notes } = req.body;

    if (!vendorId) {
      return res.status(401).json({
        success: false,
        message: 'Unauthorized. Vendor authentication required.',
      });
    }

    // Check if email already exists
    const existingScanner = await TicketScannerAccess.findOne({ email: email.toLowerCase() });
    if (existingScanner) {
      return res.status(400).json({
        success: false,
        message: 'A scanner account with this email already exists.',
      });
    }

    // Validate allowed events belong to this vendor (Event model uses vendorId, not createdBy)
    let resolvedVendorId = vendorId;
    if (allowedEvents && allowedEvents.length > 0) {
      const eventQuery: any = { _id: { $in: allowedEvents } };
      if (!isAdmin) {
        eventQuery.vendorId = vendorId;
      }

      const events = await Event.find(eventQuery);

      if (events.length !== allowedEvents.length) {
        return res.status(400).json({
          success: false,
          message: 'Some events do not belong to you or do not exist.',
        });
      }

      // For admin-created scanners, bind ownership to the event's vendor
      if (isAdmin && events[0]?.vendorId) {
        resolvedVendorId = events[0].vendorId;
      }
    }

    const scannerAccess = new TicketScannerAccess({
      vendorId: resolvedVendorId,
      name,
      email: email.toLowerCase(),
      password,
      phone: phone || '',
      allowedEvents: allowedEvents || [],
      notes: notes || '',
      isActive: true,
    });

    await scannerAccess.save();

    // Remove password from response
    const response = scannerAccess.toObject() as any;
    delete response.password;

    return res.status(201).json({
      success: true,
      message: 'Scanner access created successfully.',
      data: response,
    });
  } catch (error: any) {
    console.error('Create scanner access error:', error);
    return res.status(500).json({
      success: false,
      message: error.message || 'Failed to create scanner access.',
    });
  }
};

/**
 * Get all scanner access accounts for a vendor
 */
export const getVendorScannerAccounts = async (req: Request, res: Response) => {
  try {
    const vendorId = (req as any).user?._id;
    const { page = 1, limit = 10, isActive, search } = req.query;

    if (!vendorId) {
      return res.status(401).json({
        success: false,
        message: 'Unauthorized.',
      });
    }

    const query: any = { vendorId };
    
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
    
    const [scanners, total] = await Promise.all([
      TicketScannerAccess.find(query)
        .select('-password -scannerToken')
        .populate('allowedEvents', 'title startDate')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(Number(limit)),
      TicketScannerAccess.countDocuments(query),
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
  } catch (error: any) {
    console.error('Get scanner accounts error:', error);
    return res.status(500).json({
      success: false,
      message: error.message || 'Failed to get scanner accounts.',
    });
  }
};

/**
 * Get single scanner access by ID
 */
export const getScannerAccessById = async (req: Request, res: Response) => {
  try {
    const vendorId = (req as any).user?._id;
    const { id } = req.params;

    const scanner = await TicketScannerAccess.findOne({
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
  } catch (error: any) {
    console.error('Get scanner access error:', error);
    return res.status(500).json({
      success: false,
      message: error.message || 'Failed to get scanner access.',
    });
  }
};

/**
 * Update scanner access
 */
export const updateScannerAccess = async (req: Request, res: Response) => {
  try {
    const user = (req as any).user;
    const vendorId = user?._id;
    const isAdmin = user?.role === 'admin';
    const { id } = req.params;
    const { name, phone, allowedEvents, notes, isActive, password } = req.body;

    const scannerQuery: any = { _id: id };
    if (!isAdmin) {
      scannerQuery.vendorId = vendorId;
    }

    const scanner = await TicketScannerAccess.findOne(scannerQuery);
    
    if (!scanner) {
      return res.status(404).json({
        success: false,
        message: 'Scanner access not found.',
      });
    }

    // Validate allowed events if provided (Event model uses vendorId, not createdBy)
    if (allowedEvents && allowedEvents.length > 0) {
      const eventQuery: any = { _id: { $in: allowedEvents } };
      if (!isAdmin) {
        eventQuery.vendorId = vendorId;
      }

      const events = await Event.find(eventQuery);
      
      if (events.length !== allowedEvents.length) {
        return res.status(400).json({
          success: false,
          message: 'Some events do not belong to you or do not exist.',
        });
      }
    }

    // Update fields
    if (name !== undefined) scanner.name = name;
    if (phone !== undefined) scanner.phone = phone;
    if (allowedEvents !== undefined) scanner.allowedEvents = allowedEvents;
    if (notes !== undefined) scanner.notes = notes;
    if (isActive !== undefined) scanner.isActive = isActive;
    if (password) scanner.password = password; // Will be hashed by pre-save hook

    await scanner.save();

    const response = scanner.toObject() as any;
    delete response.password;
    delete response.scannerToken;

    return res.status(200).json({
      success: true,
      message: 'Scanner access updated successfully.',
      data: response,
    });
  } catch (error: any) {
    console.error('Update scanner access error:', error);
    return res.status(500).json({
      success: false,
      message: error.message || 'Failed to update scanner access.',
    });
  }
};

/**
 * Delete scanner access
 */
export const deleteScannerAccess = async (req: Request, res: Response) => {
  try {
    const vendorId = (req as any).user?._id;
    const { id } = req.params;

    const scanner = await TicketScannerAccess.findOneAndDelete({ _id: id, vendorId });
    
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
  } catch (error: any) {
    console.error('Delete scanner access error:', error);
    return res.status(500).json({
      success: false,
      message: error.message || 'Failed to delete scanner access.',
    });
  }
};

/**
 * Toggle scanner access status (activate/deactivate)
 */
export const toggleScannerStatus = async (req: Request, res: Response) => {
  try {
    const vendorId = (req as any).user?._id;
    const { id } = req.params;

    const scanner = await TicketScannerAccess.findOne({ _id: id, vendorId });
    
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
    
    await scanner.save();

    return res.status(200).json({
      success: true,
      message: `Scanner access ${scanner.isActive ? 'activated' : 'deactivated'} successfully.`,
      data: { isActive: scanner.isActive },
    });
  } catch (error: any) {
    console.error('Toggle scanner status error:', error);
    return res.status(500).json({
      success: false,
      message: error.message || 'Failed to toggle scanner status.',
    });
  }
};

// ============ SCANNER LOGIN & AUTHENTICATION ============

/**
 * Scanner login - For Flutter app scanner login
 */
export const scannerLogin = async (req: Request, res: Response) => {
  try {
    const { email, password, deviceInfo } = req.body;

    if (!email || !password) {
      return res.status(400).json({
        success: false,
        message: 'Email and password are required.',
      });
    }

    const scanner = await TicketScannerAccess.findOne({ 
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

    const isMatch = await scanner.comparePassword(password);
    if (!isMatch) {
      return res.status(401).json({
        success: false,
        message: 'Invalid credentials.',
      });
    }

    // Generate scanner token
    const token = jwt.sign(
      { 
        scannerId: scanner._id,
        vendorId: scanner.vendorId,
        type: 'scanner',
      },
      JWT_SECRET,
      { expiresIn: SCANNER_TOKEN_EXPIRY }
    );

    // Update scanner record
    scanner.scannerToken = token;
    scanner.tokenExpiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24 hours
    scanner.lastLoginAt = new Date();
    scanner.deviceInfo = deviceInfo || '';
    await scanner.save();

    // Get allowed events with details
    let allowedEventsData: any[] = [];
    if (scanner.allowedEvents.length > 0) {
      allowedEventsData = await Event.find({
        _id: { $in: scanner.allowedEvents },
      }).select('title startDate endDate location posterImage');
    } else {
      // If no specific events, get all vendor's active events
      allowedEventsData = await Event.find({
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
  } catch (error: any) {
    console.error('Scanner login error:', error);
    return res.status(500).json({
      success: false,
      message: error.message || 'Login failed.',
    });
  }
};

/**
 * Scanner logout
 */
export const scannerLogout = async (req: Request, res: Response) => {
  try {
    const scannerId = (req as any).scanner?._id;
    
    if (scannerId) {
      await TicketScannerAccess.findByIdAndUpdate(scannerId, {
        scannerToken: '',
        tokenExpiresAt: null,
      });
    }

    return res.status(200).json({
      success: true,
      message: 'Logged out successfully.',
    });
  } catch (error: any) {
    console.error('Scanner logout error:', error);
    return res.status(500).json({
      success: false,
      message: 'Logout failed.',
    });
  }
};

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

const findTicketByScanCode = async (rawCode: string) => {
  const code = String(rawCode || '').trim();
  if (!code) return null;

  // If Flutter/scanner returns the full QR JSON string, extract identifiers from it
  let parsedIds: {
    ticketScannerId?: string;
    ticketNumber?: string;
    bookingId?: string;
    bookingReference?: string;
  } = {};

  if (code.startsWith('{')) {
    try {
      const parsed = JSON.parse(code);
      parsedIds = {
        ticketScannerId: parsed.ticketScannerId || parsed.scannerId,
        ticketNumber: parsed.ticketNumber,
        bookingId: parsed.bookingId,
        bookingReference: parsed.bookingReference,
      };
    } catch {
      // not JSON — treat as plain code
    }
  }

  const candidates = [
    code,
    code.toUpperCase(),
    parsedIds.ticketScannerId,
    parsedIds.ticketNumber,
    parsedIds.bookingReference,
  ].filter(Boolean) as string[];

  // 1) Direct e-ticket match (scanner id / ticket number)
  let ticket = await EventETicket.findOne({
    $or: [
      { ticketScannerId: { $in: candidates } },
      { ticketNumber: { $in: candidates } },
    ],
  }).populate(populateTicketBooking);

  if (ticket) return ticket;

  // 2) QR may embed bookingId
  if (parsedIds.bookingId && mongoose.Types.ObjectId.isValid(parsedIds.bookingId)) {
    ticket = await EventETicket.findOne({
      bookingId: parsedIds.bookingId,
      isUsed: false,
    })
      .sort({ createdAt: 1 })
      .populate(populateTicketBooking);

    if (!ticket) {
      ticket = await EventETicket.findOne({ bookingId: parsedIds.bookingId })
        .sort({ createdAt: 1 })
        .populate(populateTicketBooking);
    }
    if (ticket) return ticket;
  }

  // 3) Frontend barcode uses EventBooking.bookingReference (EBK...)
  const booking = await EventBooking.findOne({
    bookingReference: { $in: candidates },
  }).select('_id bookingReference');

  if (!booking) return null;

  // Prefer an unused ticket for multi-quantity bookings; fall back to any ticket
  ticket = await EventETicket.findOne({
    bookingId: booking._id,
    isUsed: false,
  })
    .sort({ createdAt: 1 })
    .populate(populateTicketBooking);

  if (!ticket) {
    ticket = await EventETicket.findOne({ bookingId: booking._id })
      .sort({ createdAt: 1 })
      .populate(populateTicketBooking);
  }

  return ticket;
};

/**
 * Validate a ticket by scanning barcode/QR code
 * Accepts bookingReference (EBK...), ticketNumber (ETK...), ticketScannerId (SCAN...),
 * or QR JSON containing those fields.
 */
export const validateTicket = async (req: Request, res: Response) => {
  try {
    const scanner = (req as any).scanner as ITicketScannerAccess;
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
    const ticket = await findTicketByScanCode(scannedCode);

    // Create scan log entry
    const createScanLog = async (
      result: string,
      message: string,
      ticketDetails?: any,
      eventId?: mongoose.Types.ObjectId
    ) => {
      const booking = ticket?.bookingId as any;
      const scanLog = new TicketScanLog({
        scannerId: scanner._id,
        ticketId: ticket?._id,
        bookingReference: booking?.bookingReference || scannedCode,
        eventId,
        scanResult: result,
        scanMessage: message,
        ticketDetails,
        location: location || {},
        deviceInfo: deviceInfo || '',
      });
      await scanLog.save();

      // Update scanner stats
      scanner.lastScanAt = new Date();
      scanner.totalScans += 1;
      await scanner.save();
    };

    // Ticket not found
    if (!ticket) {
      const bookingOnly = await EventBooking.findOne({
        bookingReference: { $in: [scannedCode, scannedCode.toUpperCase()] },
      }).select('_id bookingReference paymentStatus bookingStatus');

      await createScanLog(
        'not_found',
        bookingOnly
          ? `Booking ${bookingOnly.bookingReference} found but no e-ticket was generated.`
          : 'Ticket not found in the system.',
      );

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
      await createScanLog('invalid', 'Ticket has no linked booking.');
      return res.status(400).json({
        success: false,
        scanResult: 'invalid',
        message: 'Ticket booking record is missing.',
      });
    }

    const booking = ticket.bookingId as any;
    const event = booking?.eventId;
    const customer = booking?.userId;

    // Check if this scanner is allowed to scan this event's tickets
    const eventVendorId = event?.vendorId?.toString();
    const scannerVendorId = scanner.vendorId.toString();

    // Verify the event belongs to scanner's vendor
    if (eventVendorId !== scannerVendorId) {
      await createScanLog(
        'wrong_event',
        'This ticket belongs to a different vendor.',
        {
          eventName: event?.title,
        },
        event?._id
      );

      return res.status(403).json({
        success: false,
        scanResult: 'wrong_event',
        message: 'You are not authorized to scan tickets for this event.',
      });
    }

    // If scanner has specific allowed events, check if this event is in the list
    if (scanner.allowedEvents.length > 0) {
      const isAllowed = scanner.allowedEvents.some(
        (allowedId) => allowedId.toString() === event?._id?.toString()
      );
      
      if (!isAllowed) {
        await createScanLog(
          'wrong_event',
          'Scanner not authorized for this specific event.',
          {
            eventName: event?.title,
          },
          event?._id
        );

        return res.status(403).json({
          success: false,
          scanResult: 'wrong_event',
          message: 'You are not authorized to scan tickets for this specific event.',
        });
      }
    }

    // Check booking status
    if (booking?.bookingStatus !== 'confirmed') {
      await createScanLog(
        'invalid',
        `Booking status is ${booking?.bookingStatus}`,
        {
          customerName: customer?.name,
          eventName: event?.title,
        },
        event?._id
      );

      return res.status(400).json({
        success: false,
        scanResult: 'invalid',
        message: `This booking is ${booking?.bookingStatus}. Entry not allowed.`,
      });
    }

    // ===========================================================
    // EVENT PASS — multi-day scan logic
    // A pass can be scanned ONCE PER EVENT DAY for the duration of
    // the event. We track each day's scan in `passUsageHistory` and
    // only flip `isUsed = true` when every event day has been scanned.
    // ===========================================================
    if (booking?.bookingType === 'pass') {
      const eventDays = enumerateEventDays(event?.startDate, event?.endDate);
      const todayKey = toUtcDayStart(new Date()).getTime();

      // Pre-scan window: 2 hours before first day, end of last day + 4 hours
      const firstDayStart = eventDays[0];
      const lastDayStart = eventDays[eventDays.length - 1] || firstDayStart;
      const entryStartTime = new Date(
        firstDayStart.getTime() - 2 * 60 * 60 * 1000,
      );
      const entryEndTime = new Date(
        lastDayStart.getTime() + 28 * 60 * 60 * 1000, // end-of-day + 4h
      );
      const now = new Date();

      // The day this scan corresponds to. If scanned outside the event window
      // we still log it but report as expired / not yet active.
      let scanDay: Date | null = eventDays.find(
        (d) => d.getTime() === todayKey,
      ) || null;

      if (!scanDay) {
        if (now < entryStartTime) {
          await createScanLog(
            'invalid',
            'Pass scanned before the event has started.',
            {
              customerName: customer?.name,
              eventName: event?.title,
              eventDate: event?.startDate,
              ticketType: booking?.eventPass || booking?.seatType,
            },
            event?._id,
          );
          return res.status(400).json({
            success: false,
            scanResult: 'invalid',
            message: 'This event has not started yet.',
          });
        }
        if (now > entryEndTime) {
          await createScanLog(
            'expired',
            'Pass scanned after the event has ended.',
            {
              customerName: customer?.name,
              eventName: event?.title,
              eventDate: event?.startDate,
              ticketType: booking?.eventPass || booking?.seatType,
            },
            event?._id,
          );
          return res.status(400).json({
            success: false,
            scanResult: 'expired',
            message: 'This pass has expired - the event has ended.',
          });
        }
        // Outside an exact event day but within the buffer window: assign to nearest day.
        scanDay = eventDays.reduce((closest, d) =>
          Math.abs(d.getTime() - now.getTime()) <
          Math.abs(closest.getTime() - now.getTime())
            ? d
            : closest,
        firstDayStart);
      }

      const usageHistory = ticket.passUsageHistory || [];
      const alreadyScannedToday = usageHistory.some(
        (u: any) => toUtcDayStart(u.dayDate).getTime() === scanDay!.getTime(),
      );

      if (alreadyScannedToday) {
        const previous = usageHistory.find(
          (u: any) => toUtcDayStart(u.dayDate).getTime() === scanDay!.getTime(),
        );
        await createScanLog(
          'already_used',
          `Pass already scanned on ${scanDay!.toDateString()}`,
          {
            customerName: customer?.name,
            eventName: event?.title,
            eventDate: scanDay,
            ticketType: booking?.eventPass || booking?.seatType,
          },
          event?._id,
        );
        return res.status(400).json({
          success: false,
          scanResult: 'already_used',
          message: 'This pass has already been scanned for today.',
          usedAt: previous?.scannedAt,
          ticketDetails: {
            customerName: customer?.name,
            eventName: event?.title,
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
          dayDate: scanDay!,
          scannedAt: new Date(),
          scannedBy: scanner._id as mongoose.Types.ObjectId,
          scanLocation: location?.address || '',
        } as any,
      ];

      // If the pass has been scanned for every event day, mark it fully used.
      if ((ticket.passUsageHistory?.length || 0) >= eventDays.length) {
        ticket.isUsed = true;
        ticket.usedAt = new Date();
        ticket.scannedBy = scanner._id as mongoose.Types.ObjectId;
        ticket.scanLocation = location?.address || '';
      }

      await ticket.save();

      const dayIndex =
        eventDays.findIndex((d) => d.getTime() === scanDay!.getTime()) + 1;
      const totalDays = eventDays.length;
      const daysScanned = ticket.passUsageHistory?.length || 0;
      const daysRemaining = Math.max(0, totalDays - daysScanned);

      const passPerks = booking?.passPerks || {};

      const passDetails = {
        customerName: customer?.name,
        customerEmail: customer?.email,
        customerPhone: customer?.phone,
        ticketType: booking?.eventPass || booking?.seatType,
        quantity: ticket.quantity,
        eventName: event?.title,
        eventDate: scanDay,
        eventLocation: event?.location,
        bookingType: 'pass',
        passDay: dayIndex,
        totalDays,
        daysScanned,
        daysRemaining,
        foodIncluded: !!passPerks.foodIncluded,
        parkingAvailable: !!passPerks.parkingAvailable,
      };

      await createScanLog(
        'valid',
        `Pass validated for day ${dayIndex} of ${totalDays}.`,
        passDetails,
        event?._id,
      );

      return res.status(200).json({
        success: true,
        scanResult: 'valid',
        message: `Entry allowed - Day ${dayIndex} of ${totalDays}.`,
        data: {
          ticketNumber: ticket.ticketNumber,
          bookingReference: booking?.bookingReference,
          bookingType: 'pass',
          customer: {
            name: customer?.name,
            email: customer?.email,
            phone: customer?.phone,
          },
          event: {
            title: event?.title,
            date: scanDay,
            startDate: event?.startDate,
            endDate: event?.endDate,
            location: event?.location,
            posterImage: event?.posterImage,
          },
          ticket: {
            type: booking?.eventPass || booking?.seatType,
            quantity: ticket.quantity,
            amount: booking?.finalAmount,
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
      await createScanLog(
        'already_used',
        `Ticket was already used at ${ticket.usedAt}`,
        {
          customerName: customer?.name,
          eventName: event?.title,
          eventDate: event?.startDate,
        },
        event?._id
      );

      return res.status(400).json({
        success: false,
        scanResult: 'already_used',
        message: 'This ticket has already been used.',
        usedAt: ticket.usedAt,
        ticketDetails: {
          customerName: customer?.name,
          eventName: event?.title,
          quantity: ticket.quantity,
        },
      });
    }

    // Check event date (optional - allow entry on event day)
    const eventStartDate = new Date(event?.startDate);
    const eventEndDate = event?.endDate ? new Date(event.endDate) : eventStartDate;
    const now = new Date();
    
    // Allow entry from event start date minus 2 hours to event end date plus 4 hours
    const entryStartTime = new Date(eventStartDate.getTime() - 2 * 60 * 60 * 1000);
    const entryEndTime = new Date(eventEndDate.getTime() + 4 * 60 * 60 * 1000);

    if (now < entryStartTime || now > entryEndTime) {
      // Just warn but still allow (vendor decision)
      console.log(`Ticket scanned outside event time window for event: ${event?.title}`);
    }

    // ✅ VALID TICKET - Mark as used
    ticket.isUsed = true;
    ticket.usedAt = new Date();
    ticket.scannedBy = scanner._id as mongoose.Types.ObjectId;
    ticket.scanLocation = location?.address || '';
    await ticket.save();

    const ticketDetails = {
      customerName: customer?.name,
      customerEmail: customer?.email,
      customerPhone: customer?.phone,
      ticketType: booking?.seatType,
      quantity: ticket.quantity,
      eventName: event?.title,
      eventDate: event?.startDate,
      eventLocation: event?.location,
    };

    await createScanLog('valid', 'Ticket validated successfully.', ticketDetails, event?._id);

    return res.status(200).json({
      success: true,
      scanResult: 'valid',
      message: 'Ticket validated successfully! Entry allowed.',
      data: {
        ticketNumber: ticket.ticketNumber,
        bookingReference: booking?.bookingReference,
        customer: {
          name: customer?.name,
          email: customer?.email,
          phone: customer?.phone,
        },
        event: {
          title: event?.title,
          date: event?.startDate,
          location: event?.location,
          posterImage: event?.posterImage,
        },
        ticket: {
          type: booking?.seatType,
          quantity: ticket.quantity,
          amount: booking?.finalAmount,
        },
        validatedAt: ticket.usedAt,
      },
    });
  } catch (error: any) {
    console.error('Validate ticket error:', error);
    return res.status(500).json({
      success: false,
      scanResult: 'error',
      message: error.message || 'Failed to validate ticket.',
    });
  }
};

/**
 * Get scan history for a scanner
 */
export const getScanHistory = async (req: Request, res: Response) => {
  try {
    const scanner = (req as any).scanner as ITicketScannerAccess;
    const { page = 1, limit = 20, eventId, scanResult } = req.query;

    if (!scanner) {
      return res.status(401).json({
        success: false,
        message: 'Scanner authentication required.',
      });
    }

    const query: any = { scannerId: scanner._id };
    
    if (eventId) {
      query.eventId = eventId;
    }
    
    if (scanResult) {
      query.scanResult = scanResult;
    }

    const skip = (Number(page) - 1) * Number(limit);

    const [logs, total] = await Promise.all([
      TicketScanLog.find(query)
        .populate('eventId', 'title')
        .sort({ scannedAt: -1 })
        .skip(skip)
        .limit(Number(limit)),
      TicketScanLog.countDocuments(query),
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
  } catch (error: any) {
    console.error('Get scan history error:', error);
    return res.status(500).json({
      success: false,
      message: error.message || 'Failed to get scan history.',
    });
  }
};

/**
 * Get scan statistics for a scanner
 */
export const getScanStats = async (req: Request, res: Response) => {
  try {
    const scanner = (req as any).scanner as ITicketScannerAccess;
    const { eventId } = req.query;

    if (!scanner) {
      return res.status(401).json({
        success: false,
        message: 'Scanner authentication required.',
      });
    }

    const matchQuery: any = { scannerId: scanner._id };
    if (eventId) {
      matchQuery.eventId = new mongoose.Types.ObjectId(eventId as string);
    }

    const stats = await TicketScanLog.aggregate([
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

    const todayStats = await TicketScanLog.aggregate([
      {
        $match: {
          ...matchQuery,
          scannedAt: { $gte: todayStart },
        },
      },
      {
        $group: {
          _id: '$scanResult',
          count: { $sum: 1 },
        },
      },
    ]);

    const formatStats = (statsArray: any[]) => {
      const result: any = {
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
  } catch (error: any) {
    console.error('Get scan stats error:', error);
    return res.status(500).json({
      success: false,
      message: error.message || 'Failed to get scan statistics.',
    });
  }
};

/**
 * Get vendor's scan logs (for admin panel)
 */
export const getVendorScanLogs = async (req: Request, res: Response) => {
  try {
    const vendorId = (req as any).user?._id;
    const { page = 1, limit = 20, scannerId, eventId, scanResult } = req.query;

    if (!vendorId) {
      return res.status(401).json({
        success: false,
        message: 'Unauthorized.',
      });
    }

    // Get all scanner IDs for this vendor
    const scannerIds = await TicketScannerAccess.find({ vendorId }).distinct('_id');

    const query: any = { scannerId: { $in: scannerIds } };
    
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

    const [logs, total] = await Promise.all([
      TicketScanLog.find(query)
        .populate('scannerId', 'name email')
        .populate('eventId', 'title')
        .sort({ scannedAt: -1 })
        .skip(skip)
        .limit(Number(limit)),
      TicketScanLog.countDocuments(query),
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
  } catch (error: any) {
    console.error('Get vendor scan logs error:', error);
    return res.status(500).json({
      success: false,
      message: error.message || 'Failed to get scan logs.',
    });
  }
};
