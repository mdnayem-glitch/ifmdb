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
exports.RazorpayPaymentController = void 0;
const http_status_1 = __importDefault(require("http-status"));
const mongoose_1 = __importDefault(require("mongoose"));
const qrcode_1 = __importDefault(require("qrcode"));
const catchAsync_1 = require("../../utils/catchAsync");
const sendResponse_1 = require("../../utils/sendResponse");
const events_model_1 = __importDefault(require("./events.model"));
const event_booking_model_1 = require("./event-booking.model");
const wallet_controller_1 = require("../wallet/wallet.controller");
const razorpayService_1 = __importDefault(require("../../services/razorpayService"));
const razorpayRouteService_1 = __importDefault(require("../../services/razorpayRouteService"));
const event_booking_controller_1 = require("./event-booking.controller");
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
// Generate unique ticket scanner ID
const generateTicketScannerId = () => {
    const timestamp = Date.now().toString(36);
    const randomStr = Math.random().toString(36).substring(2, 10);
    const checksum = Math.random().toString(36).substring(2, 4);
    return `SCAN${timestamp}${randomStr}${checksum}`.toUpperCase();
};
// Create Razorpay order and booking
const createRazorpayOrder = (0, catchAsync_1.catchAsync)((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    var _a;
    const { id: eventId } = req.params;
    const { userId, quantity, bookingType = 'ticket', seatType = 'Normal', eventPass, eventCategory = 'Ticket Booking', attendanceDate, customerDetails, countryCode = 'IN' } = req.body;
    // Validate event
    const event = yield events_model_1.default.findById(eventId);
    if (!event || !event.isActive || !['upcoming', 'ongoing'].includes(event.status)) {
        return (0, sendResponse_1.sendResponse)(res, {
            statusCode: http_status_1.default.NOT_FOUND,
            success: false,
            message: 'Event not available for booking',
            data: null,
        });
    }
    // Validate attendance date (must fall within event start-end for multi-day events)
    const attendance = (0, event_booking_controller_1.resolveAttendanceDate)(attendanceDate, {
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
    }
    // === REGULAR TICKET (seat type) ===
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
    }
    else if (event.availableSeats < quantity) {
        return (0, sendResponse_1.sendResponse)(res, {
            statusCode: http_status_1.default.BAD_REQUEST,
            success: false,
            message: 'Not enough seats available',
            data: null,
        });
    }
    // Calculate amounts (no booking fee or GST)
    const totalAmount = unitPrice * quantity;
    const bookingFee = 0;
    const taxAmount = 0;
    const finalAmount = totalAmount;
    const bookingReference = generateBookingReference();
    // Get currency based on country code
    const currency = razorpayService_1.default.getCurrencyForCountry(countryCode);
    try {
        // Check if vendor has Razorpay Route linked account for split payment
        const vendorId = (_a = event.vendorId) === null || _a === void 0 ? void 0 : _a.toString();
        let linkedAccountId = null;
        if (vendorId) {
            linkedAccountId = yield wallet_controller_1.WalletController.getVendorLinkedAccountId(vendorId);
        }
        const orderNotes = {
            eventId: eventId,
            userId: userId,
            quantity: quantity.toString(),
            seatType: seatType,
            customerName: customerDetails.name,
            customerEmail: customerDetails.email,
        };
        let razorpayOrder;
        if (linkedAccountId && currency === 'INR') {
            // Route payment: Create order with transfer to vendor's linked account
            const platformFeePercentage = yield wallet_controller_1.WalletController.getPlatformFeePercentage('events', event.isGovernmentEvent || false);
            const amountInPaise = Math.round(finalAmount * 100);
            const platformFeeInPaise = Math.round((amountInPaise * platformFeePercentage) / 100);
            const vendorAmountInPaise = amountInPaise - platformFeeInPaise;
            // Events: on_hold=true - vendor must request withdrawal, admin approves to release funds
            razorpayOrder = yield razorpayService_1.default.createOrderWithTransfers({
                amount: finalAmount,
                currency: 'INR',
                receipt: bookingReference,
                notes: orderNotes,
            }, [{
                    account: linkedAccountId,
                    amount: vendorAmountInPaise,
                    currency: 'INR',
                    notes: {
                        eventId: eventId,
                        vendorId: vendorId,
                        platformFee: platformFeePercentage.toString(),
                        serviceType: 'events',
                    },
                    linked_account_notes: ['eventId', 'vendorId'],
                    on_hold: true,
                }]);
        }
        else {
            // Normal order (no Route transfer)
            razorpayOrder = yield razorpayService_1.default.createOrder({
                amount: finalAmount,
                currency: currency,
                receipt: bookingReference,
                notes: orderNotes,
            });
        }
        // Create booking with pending status
        const bookingData = Object.assign(Object.assign({ eventId: new mongoose_1.default.Types.ObjectId(eventId) }, (0, event_booking_controller_1.buildEventBookingSnapshot)(event)), { userId: new mongoose_1.default.Types.ObjectId(userId), bookingReference,
            quantity,
            bookingType, seatType: bookingType === 'pass' ? (eventPass || 'Pass') : seatType, eventPass: bookingType === 'pass' ? eventPass : '', passPerks: bookingType === 'pass' && resolvedPass
                ? {
                    foodIncluded: !!resolvedPass.foodIncluded,
                    parkingAvailable: !!resolvedPass.parkingAvailable,
                    description: resolvedPass.description || '',
                }
                : undefined, eventCategory, attendanceDate: bookingType === 'pass' ? null : attendance.value, unitPrice,
            totalAmount,
            bookingFee,
            taxAmount, discountAmount: 0, finalAmount, paymentStatus: 'pending', bookingStatus: 'pending', paymentMethod: 'razorpay', cashfreeOrderId: razorpayOrder.id, transactionId: razorpayOrder.id, bookedAt: new Date(), expiresAt: new Date(Date.now() + 15 * 60 * 1000), customerDetails });
        const newBooking = yield event_booking_model_1.EventBooking.create(bookingData);
        // Record initial transaction
        yield event_booking_model_1.EventPaymentTransaction.create({
            bookingId: newBooking._id,
            paymentGateway: 'razorpay',
            gatewayTransactionId: razorpayOrder.id,
            amount: finalAmount,
            currency: currency,
            status: 'pending',
            paymentMethod: 'razorpay',
            gatewayResponse: razorpayOrder,
        });
        return (0, sendResponse_1.sendResponse)(res, {
            statusCode: http_status_1.default.CREATED,
            success: true,
            message: 'Razorpay payment order created successfully',
            data: {
                booking: newBooking,
                paymentGateway: 'razorpay',
                razorpayOrder: {
                    orderId: razorpayOrder.id,
                    amount: razorpayOrder.amount,
                    currency: razorpayOrder.currency,
                    keyId: razorpayService_1.default.getRazorpayKeyId(),
                },
                event: {
                    id: event._id,
                    title: event.title,
                }
            },
        });
    }
    catch (error) {
        console.error('Razorpay order creation error:', error);
        return (0, sendResponse_1.sendResponse)(res, {
            statusCode: http_status_1.default.BAD_REQUEST,
            success: false,
            message: 'Failed to create payment order',
            data: error.message || null,
        });
    }
}));
// Verify Razorpay payment
const verifyRazorpayPayment = (0, catchAsync_1.catchAsync)((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    var _a, _b, _c, _d, _e;
    const { orderId, paymentId, signature } = req.body;
    // Verify signature
    const isValid = razorpayService_1.default.verifyPaymentSignature(orderId, paymentId, signature);
    if (!isValid) {
        return (0, sendResponse_1.sendResponse)(res, {
            statusCode: http_status_1.default.BAD_REQUEST,
            success: false,
            message: 'Invalid payment signature',
            data: null,
        });
    }
    try {
        // Fetch payment details from Razorpay
        const payment = yield razorpayService_1.default.fetchPayment(paymentId);
        // Find booking by order ID
        const booking = yield event_booking_model_1.EventBooking.findOne({
            $or: [
                { cashfreeOrderId: orderId },
                { transactionId: orderId }
            ]
        });
        if (!booking) {
            return (0, sendResponse_1.sendResponse)(res, {
                statusCode: http_status_1.default.NOT_FOUND,
                success: false,
                message: 'Booking not found',
                data: null,
            });
        }
        // Update transaction record
        yield event_booking_model_1.EventPaymentTransaction.findOneAndUpdate({ gatewayTransactionId: orderId }, {
            status: payment.status === 'captured' ? 'completed' : payment.status,
            gatewayResponse: payment,
            processedAt: new Date(),
        });
        if (payment.status === 'captured') {
            // Update booking to completed
            booking.paymentStatus = 'completed';
            booking.bookingStatus = 'confirmed';
            // Update event seat / pass availability
            const event = yield events_model_1.default.findById(booking.eventId);
            if (event) {
                if (!booking.eventTitle || !booking.vendorId) {
                    Object.assign(booking, (0, event_booking_controller_1.buildEventBookingSnapshot)(event));
                }
                if (booking.bookingType === 'pass' && booking.eventPass) {
                    // Pass booking - decrement the specific event pass availability
                    const pass = (_a = event.eventPasses) === null || _a === void 0 ? void 0 : _a.find((p) => p.name.toLowerCase() === booking.eventPass.toLowerCase());
                    if (pass) {
                        pass.availablePasses = Math.max(0, pass.availablePasses - booking.quantity);
                    }
                    event.totalTicketsSold = (event.totalTicketsSold || 0) + booking.quantity;
                }
                else {
                    // Regular ticket - decrement seat type + general availableSeats
                    if (event.seatTypes && event.seatTypes.length > 0) {
                        const seatType = event.seatTypes.find((st) => st.name.toLowerCase() === booking.seatType.toLowerCase());
                        if (seatType) {
                            seatType.availableSeats = Math.max(0, seatType.availableSeats - booking.quantity);
                        }
                    }
                    event.availableSeats = Math.max(0, event.availableSeats - booking.quantity);
                    event.totalTicketsSold = (event.totalTicketsSold || 0) + booking.quantity;
                }
                yield event.save();
            }
            yield booking.save();
            // Generate e-tickets
            const eTickets = [];
            for (let i = 0; i < booking.quantity; i++) {
                const ticketNumber = generateTicketNumber();
                const ticketScannerId = generateTicketScannerId();
                const qrData = JSON.stringify({
                    ticketNumber,
                    ticketScannerId,
                    bookingId: booking._id,
                    eventId: booking.eventId,
                    userId: booking.userId,
                });
                const qrCodeUrl = yield qrcode_1.default.toDataURL(qrData);
                const eTicket = yield event_booking_model_1.EventETicket.create({
                    bookingId: booking._id,
                    ticketNumber,
                    ticketScannerId,
                    qrCodeData: qrData,
                    qrCodeImageUrl: qrCodeUrl,
                    quantity: 1,
                });
                eTickets.push(eTicket);
            }
            // Credit vendor wallet if event has a vendor
            const eventData = event;
            if (eventData && eventData.vendorId) {
                try {
                    // Fetch transfer ID from Razorpay using payment ID
                    // GET /v1/payments/:paymentId/transfers returns all transfers created for this payment
                    let razorpayTransferId = '';
                    try {
                        const transfersResult = yield razorpayRouteService_1.default.fetchPaymentTransfers(paymentId);
                        if (transfersResult.success && ((_c = (_b = transfersResult.data) === null || _b === void 0 ? void 0 : _b.items) === null || _c === void 0 ? void 0 : _c.length) > 0) {
                            razorpayTransferId = transfersResult.data.items[0].id || '';
                            console.log(`Event payment ${paymentId} → Route transfer ${razorpayTransferId}`);
                        }
                        else {
                            console.log(`No Route transfers found for event payment ${paymentId}`);
                        }
                    }
                    catch (e) {
                        console.error(`Failed to fetch transfers for payment ${paymentId}:`, e);
                    }
                    yield wallet_controller_1.WalletController.creditVendorEarnings({
                        vendorId: eventData.vendorId.toString(),
                        amount: booking.finalAmount,
                        serviceType: 'events',
                        referenceType: 'event_booking',
                        referenceId: booking._id.toString(),
                        isGovernmentEvent: eventData.isGovernmentEvent || false,
                        razorpayTransferId,
                        razorpayPaymentId: paymentId,
                        metadata: {
                            bookingId: booking._id.toString(),
                            customerName: (_d = booking.customerDetails) === null || _d === void 0 ? void 0 : _d.name,
                            customerEmail: (_e = booking.customerDetails) === null || _e === void 0 ? void 0 : _e.email,
                            itemTitle: (event === null || event === void 0 ? void 0 : event.title) || '',
                        },
                    });
                }
                catch (walletError) {
                    console.error('Failed to credit vendor wallet:', walletError);
                }
            }
            // Populate booking with event details
            const populatedBooking = yield event_booking_model_1.EventBooking.findById(booking._id)
                .populate('eventId', 'title posterImage startDate startTime endTime location')
                .populate('userId', 'name email phone');
            return (0, sendResponse_1.sendResponse)(res, {
                statusCode: http_status_1.default.OK,
                success: true,
                message: 'Payment verified successfully',
                data: {
                    booking: populatedBooking,
                    eTickets,
                    paymentStatus: 'completed',
                },
            });
        }
        else {
            return (0, sendResponse_1.sendResponse)(res, {
                statusCode: http_status_1.default.OK,
                success: true,
                message: 'Payment is being processed',
                data: {
                    paymentStatus: payment.status,
                },
            });
        }
    }
    catch (error) {
        console.error('Payment verification error:', error);
        return (0, sendResponse_1.sendResponse)(res, {
            statusCode: http_status_1.default.BAD_REQUEST,
            success: false,
            message: 'Failed to verify payment',
            data: null,
        });
    }
}));
// Razorpay Webhook handler
const handleRazorpayWebhook = (0, catchAsync_1.catchAsync)((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const signature = req.headers['x-razorpay-signature'];
    const rawBody = JSON.stringify(req.body);
    // Verify webhook signature
    const isValid = razorpayService_1.default.verifyWebhookSignature(rawBody, signature);
    if (!isValid) {
        console.error('Invalid webhook signature');
        return res.status(401).json({ message: 'Invalid signature' });
    }
    const { event, payload } = req.body;
    if (event === 'payment.captured') {
        const payment = payload.payment.entity;
        const orderId = payment.order_id;
        // Find and update booking
        const booking = yield event_booking_model_1.EventBooking.findOne({
            $or: [
                { cashfreeOrderId: orderId },
                { transactionId: orderId }
            ]
        });
        if (booking && booking.paymentStatus !== 'completed') {
            booking.paymentStatus = 'completed';
            booking.bookingStatus = 'confirmed';
            // Update event availability
            const eventDoc = yield events_model_1.default.findById(booking.eventId);
            if (eventDoc) {
                if (!booking.eventTitle || !booking.vendorId) {
                    Object.assign(booking, (0, event_booking_controller_1.buildEventBookingSnapshot)(eventDoc));
                }
                if (booking.bookingType === 'pass' && booking.eventPass) {
                    // Pass booking - decrement pass availability
                    yield events_model_1.default.findOneAndUpdate({
                        _id: booking.eventId,
                        'eventPasses.name': booking.eventPass,
                    }, {
                        $inc: {
                            'eventPasses.$.availablePasses': -booking.quantity,
                            totalTicketsSold: booking.quantity,
                        },
                    });
                }
                else if (eventDoc.seatTypes && eventDoc.seatTypes.length > 0) {
                    yield events_model_1.default.findOneAndUpdate({
                        _id: booking.eventId,
                        'seatTypes.name': booking.seatType,
                    }, {
                        $inc: {
                            'seatTypes.$.availableSeats': -booking.quantity,
                            availableSeats: -booking.quantity,
                            totalTicketsSold: booking.quantity,
                        }
                    });
                }
                else {
                    yield events_model_1.default.findByIdAndUpdate(booking.eventId, {
                        $inc: {
                            availableSeats: -booking.quantity,
                            totalTicketsSold: booking.quantity,
                        },
                    });
                }
            }
            yield booking.save();
            // Generate e-ticket if not exists
            const existingTicket = yield event_booking_model_1.EventETicket.findOne({ bookingId: booking._id });
            if (!existingTicket) {
                for (let i = 0; i < booking.quantity; i++) {
                    const ticketNumber = generateTicketNumber();
                    const ticketScannerId = generateTicketScannerId();
                    const qrData = JSON.stringify({
                        ticketScannerId,
                        bookingId: booking._id,
                        ticketNumber,
                        eventId: booking.eventId,
                        quantity: booking.quantity,
                        seatType: booking.seatType,
                        generatedAt: new Date(),
                    });
                    const qrCodeImageUrl = yield qrcode_1.default.toDataURL(qrData);
                    yield event_booking_model_1.EventETicket.create({
                        bookingId: booking._id,
                        ticketNumber,
                        ticketScannerId,
                        qrCodeData: qrData,
                        qrCodeImageUrl,
                        quantity: 1,
                    });
                }
            }
            // Update transaction
            yield event_booking_model_1.EventPaymentTransaction.findOneAndUpdate({ gatewayTransactionId: orderId }, {
                status: 'completed',
                gatewayResponse: payment,
                processedAt: new Date(),
            });
        }
    }
    else if (event === 'payment.failed') {
        const payment = payload.payment.entity;
        const orderId = payment.order_id;
        yield event_booking_model_1.EventBooking.findOneAndUpdate({
            $or: [
                { cashfreeOrderId: orderId },
                { transactionId: orderId }
            ]
        }, { paymentStatus: 'failed', bookingStatus: 'cancelled' });
        yield event_booking_model_1.EventPaymentTransaction.findOneAndUpdate({ gatewayTransactionId: orderId }, {
            status: 'failed',
            gatewayResponse: payment,
            processedAt: new Date(),
        });
    }
    return res.status(200).json({ received: true });
}));
// Get payment status
const getPaymentStatus = (0, catchAsync_1.catchAsync)((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const { orderId } = req.params;
    const booking = yield event_booking_model_1.EventBooking.findOne({
        $or: [
            { cashfreeOrderId: orderId },
            { transactionId: orderId }
        ]
    })
        .populate('eventId', 'title posterImage startDate startTime endTime location')
        .populate('userId', 'name email phone');
    if (!booking) {
        return (0, sendResponse_1.sendResponse)(res, {
            statusCode: http_status_1.default.NOT_FOUND,
            success: false,
            message: 'Booking not found',
            data: null,
        });
    }
    let eTicket = null;
    if (booking.paymentStatus === 'completed') {
        eTicket = yield event_booking_model_1.EventETicket.findOne({ bookingId: booking._id });
    }
    return (0, sendResponse_1.sendResponse)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: 'Payment status retrieved',
        data: {
            booking,
            eTicket,
        },
    });
}));
// Initiate refund
const initiateRefund = (0, catchAsync_1.catchAsync)((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const { bookingId } = req.params;
    const { reason } = req.body;
    const booking = yield event_booking_model_1.EventBooking.findById(bookingId);
    if (!booking) {
        return (0, sendResponse_1.sendResponse)(res, {
            statusCode: http_status_1.default.NOT_FOUND,
            success: false,
            message: 'Booking not found',
            data: null,
        });
    }
    if (booking.paymentStatus !== 'completed') {
        return (0, sendResponse_1.sendResponse)(res, {
            statusCode: http_status_1.default.BAD_REQUEST,
            success: false,
            message: 'Cannot refund - payment not completed',
            data: null,
        });
    }
    try {
        // Get the payment ID from transaction
        const transaction = yield event_booking_model_1.EventPaymentTransaction.findOne({
            bookingId: booking._id,
            status: 'completed'
        });
        if (!transaction || !transaction.gatewayResponse) {
            return (0, sendResponse_1.sendResponse)(res, {
                statusCode: http_status_1.default.BAD_REQUEST,
                success: false,
                message: 'Payment transaction not found',
                data: null,
            });
        }
        // Get payment ID from gateway response
        const paymentId = transaction.gatewayResponse.id;
        const refund = yield razorpayService_1.default.refundPayment(paymentId, booking.finalAmount, { reason: reason || 'Customer requested refund' });
        // Update booking status
        booking.paymentStatus = 'refunded';
        booking.bookingStatus = 'cancelled';
        yield booking.save();
        // Release seats / passes back
        const event = yield events_model_1.default.findById(booking.eventId);
        if (event) {
            if (booking.bookingType === 'pass' && booking.eventPass) {
                yield events_model_1.default.findOneAndUpdate({
                    _id: booking.eventId,
                    'eventPasses.name': booking.eventPass,
                }, {
                    $inc: {
                        'eventPasses.$.availablePasses': booking.quantity,
                        totalTicketsSold: -booking.quantity,
                    },
                });
            }
            else if (event.seatTypes && event.seatTypes.length > 0) {
                yield events_model_1.default.findOneAndUpdate({
                    _id: booking.eventId,
                    'seatTypes.name': booking.seatType,
                }, {
                    $inc: {
                        'seatTypes.$.availableSeats': booking.quantity,
                        availableSeats: booking.quantity,
                        totalTicketsSold: -booking.quantity,
                    }
                });
            }
            else {
                yield events_model_1.default.findByIdAndUpdate(booking.eventId, {
                    $inc: {
                        availableSeats: booking.quantity,
                        totalTicketsSold: -booking.quantity,
                    },
                });
            }
        }
        return (0, sendResponse_1.sendResponse)(res, {
            statusCode: http_status_1.default.OK,
            success: true,
            message: 'Refund initiated successfully',
            data: refund,
        });
    }
    catch (error) {
        console.error('Refund error:', error);
        return (0, sendResponse_1.sendResponse)(res, {
            statusCode: http_status_1.default.BAD_REQUEST,
            success: false,
            message: 'Failed to initiate refund',
            data: error.message || null,
        });
    }
}));
exports.RazorpayPaymentController = {
    createRazorpayOrder,
    verifyRazorpayPayment,
    handleRazorpayWebhook,
    getPaymentStatus,
    initiateRefund,
};
