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
exports.DashboardController = exports.invalidateDashboardCache = void 0;
const http_status_1 = __importDefault(require("http-status"));
const mongoose_1 = __importDefault(require("mongoose"));
const lru_cache_1 = require("lru-cache");
const config_1 = __importDefault(require("../../config"));
const catchAsync_1 = require("../../utils/catchAsync");
const sendResponse_1 = require("../../utils/sendResponse");
// Short-TTL per-user cache for heavy dashboard stats (30s)
const dashboardStatsCache = new lru_cache_1.LRUCache({
    max: 500,
    ttl: Number(process.env.DASHBOARD_CACHE_TTL_MS || 30000),
});
const invalidateDashboardCache = () => {
    dashboardStatsCache.clear();
};
exports.invalidateDashboardCache = invalidateDashboardCache;
// Import models
const movies_model_1 = __importDefault(require("../movies/movies.model"));
const events_model_1 = __importDefault(require("../events/events.model"));
const event_booking_model_1 = require("../events/event-booking.model");
const watch_videos_model_1 = require("../watch-videos/watch-videos.model");
const wallet_model_1 = require("../wallet/wallet.model");
const vendor_model_1 = require("../vendor/vendor.model");
const auth_model_1 = require("../auth/auth.model");
/**
 * Get comprehensive dashboard stats
 * Admin sees full platform data, Vendor sees only their data
 */
const getDashboardStats = (0, catchAsync_1.catchAsync)((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    var _a, _b, _c, _d;
    const user = req.user;
    if (!user) {
        return (0, sendResponse_1.sendResponse)(res, {
            statusCode: http_status_1.default.UNAUTHORIZED,
            success: false,
            message: 'Unauthorized',
            data: null,
        });
    }
    const isAdmin = user.role === 'admin';
    const isVendor = user.role === 'vendor';
    const userId = user._id;
    const cacheKey = `${user.role}:${String(userId)}`;
    if (config_1.default.cache_enabled) {
        const cached = dashboardStatsCache.get(cacheKey);
        if (cached) {
            res.setHeader('X-Cache', 'HIT');
            return (0, sendResponse_1.sendResponse)(res, {
                statusCode: http_status_1.default.OK,
                success: true,
                message: 'Dashboard stats retrieved successfully',
                data: cached,
            });
        }
    }
    const now = new Date();
    const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const startOfWeek = new Date(now);
    startOfWeek.setDate(startOfWeek.getDate() - startOfWeek.getDay());
    startOfWeek.setHours(0, 0, 0, 0);
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const startOfYear = new Date(now.getFullYear(), 0, 1);
    const twelveMonthsAgo = new Date(now.getFullYear() - 1, now.getMonth(), 1);
    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
    // Vendor channel IDs needed only for vendor video counts
    const vendorChannelIds = isVendor
        ? yield watch_videos_model_1.Channel.find({ ownerId: userId }).distinct('_id')
        : [];
    const videoFilter = isAdmin ? {} : { channelId: { $in: vendorChannelIds } };
    const userObjectId = new mongoose_1.default.Types.ObjectId(userId);
    const txBaseMatch = Object.assign({ type: isAdmin ? 'platform_fee' : { $in: ['credit', 'pending_credit'] }, status: 'completed' }, (isVendor ? { userId: userObjectId } : {}));
    const sumField = isAdmin ? '$amount' : '$netAmount';
    // Run all dashboard queries in a single parallel batch with $facet consolidation
    const [totalMovies, totalEvents, totalWatchVideos, totalChannels, activeMovies, activeEvents, activeWatchVideos, txFacetResult, recentTransactions, adminExtra, vendorWallet,] = yield Promise.all([
        movies_model_1.default.countDocuments(isAdmin ? {} : { vendorId: userId }),
        events_model_1.default.countDocuments(isAdmin ? {} : { vendorId: userId }),
        watch_videos_model_1.WatchVideo.countDocuments(videoFilter),
        watch_videos_model_1.Channel.countDocuments(isVendor ? { ownerId: userId } : {}),
        movies_model_1.default.countDocuments(isAdmin
            ? { isActive: true, status: 'released' }
            : { vendorId: userId, isActive: true, status: 'released' }),
        events_model_1.default.countDocuments(isAdmin
            ? { isActive: true, status: { $in: ['upcoming', 'ongoing'] } }
            : { vendorId: userId, isActive: true, status: { $in: ['upcoming', 'ongoing'] } }),
        watch_videos_model_1.WatchVideo.countDocuments(isAdmin ? { isActive: true } : { channelId: { $in: vendorChannelIds }, isActive: true }),
        wallet_model_1.WalletTransaction.aggregate([
            { $match: txBaseMatch },
            {
                $facet: {
                    totals: [
                        {
                            $group: {
                                _id: null,
                                total: { $sum: sumField },
                                daily: {
                                    $sum: { $cond: [{ $gte: ['$createdAt', startOfDay] }, sumField, 0] },
                                },
                                weekly: {
                                    $sum: { $cond: [{ $gte: ['$createdAt', startOfWeek] }, sumField, 0] },
                                },
                                monthly: {
                                    $sum: { $cond: [{ $gte: ['$createdAt', startOfMonth] }, sumField, 0] },
                                },
                                yearly: {
                                    $sum: { $cond: [{ $gte: ['$createdAt', startOfYear] }, sumField, 0] },
                                },
                            },
                        },
                    ],
                    serviceBreakdown: [
                        {
                            $group: {
                                _id: '$serviceType',
                                total: { $sum: sumField },
                                count: { $sum: 1 },
                            },
                        },
                    ],
                    monthlyTrend: [
                        { $match: { createdAt: { $gte: twelveMonthsAgo } } },
                        {
                            $group: {
                                _id: { year: { $year: '$createdAt' }, month: { $month: '$createdAt' } },
                                total: { $sum: sumField },
                                count: { $sum: 1 },
                            },
                        },
                        { $sort: { '_id.year': 1, '_id.month': 1 } },
                    ],
                    dailyTrend: [
                        { $match: { createdAt: { $gte: thirtyDaysAgo } } },
                        {
                            $group: {
                                _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } },
                                total: { $sum: sumField },
                                count: { $sum: 1 },
                            },
                        },
                        { $sort: { _id: 1 } },
                    ],
                },
            },
        ]),
        isAdmin
            ? wallet_model_1.WalletTransaction.find({ type: 'platform_fee', status: 'completed' })
                .populate('userId', 'name email')
                .sort({ createdAt: -1 })
                .limit(10)
                .lean()
            : isVendor
                ? wallet_model_1.WalletTransaction.find({ userId, status: 'completed' })
                    .sort({ createdAt: -1 })
                    .limit(10)
                    .lean()
                : Promise.resolve([]),
        isAdmin
            ? Promise.all([
                event_booking_model_1.EventBooking.aggregate([
                    { $match: { paymentStatus: 'completed' } },
                    { $group: { _id: null, total: { $sum: '$finalAmount' }, count: { $sum: 1 } } },
                ]),
                watch_videos_model_1.VideoPurchase.aggregate([
                    { $match: { paymentStatus: 'completed' } },
                    { $group: { _id: null, total: { $sum: '$amount' }, count: { $sum: 1 } } },
                ]),
                auth_model_1.User.aggregate([
                    {
                        $group: {
                            _id: null,
                            totalUsers: { $sum: 1 },
                            totalCustomers: { $sum: { $cond: [{ $eq: ['$role', 'user'] }, 1, 0] } },
                            totalVendors: { $sum: { $cond: [{ $eq: ['$role', 'vendor'] }, 1, 0] } },
                            newUsersToday: {
                                $sum: { $cond: [{ $gte: ['$createdAt', startOfDay] }, 1, 0] },
                            },
                            newUsersThisMonth: {
                                $sum: { $cond: [{ $gte: ['$createdAt', startOfMonth] }, 1, 0] },
                            },
                        },
                    },
                ]),
                vendor_model_1.VendorApplication.aggregate([
                    { $match: { status: { $in: ['pending', 'approved'] } } },
                    { $group: { _id: '$status', count: { $sum: 1 } } },
                ]),
                wallet_model_1.WithdrawalRequest.aggregate([
                    { $match: { status: { $in: ['completed', 'pending', 'processing'] } } },
                    {
                        $group: {
                            _id: null,
                            totalVendorPayouts: {
                                $sum: { $cond: [{ $eq: ['$status', 'completed'] }, '$amount', 0] },
                            },
                            pendingWithdrawals: {
                                $sum: { $cond: [{ $in: ['$status', ['pending', 'processing']] }, 1, 0] },
                            },
                        },
                    },
                ]),
            ])
            : Promise.resolve(null),
        isVendor ? wallet_model_1.Wallet.findOne({ userId }).lean() : Promise.resolve(null),
    ]);
    const txFacet = txFacetResult[0] || {
        totals: [],
        serviceBreakdown: [],
        monthlyTrend: [],
        dailyTrend: [],
    };
    const totals = txFacet.totals[0] || {};
    const serviceBreakdown = txFacet.serviceBreakdown || [];
    const monthlyTrend = txFacet.monthlyTrend || [];
    const dailyTrend = txFacet.dailyTrend || [];
    let revenueData = {};
    let vendorStats = {};
    let userStats = {};
    if (isAdmin && adminExtra) {
        const [eventBookingsRevenue, watchVideoRevenue, userAgg, vendorAppAgg, withdrawalAgg,] = adminExtra;
        const u = userAgg[0] || {};
        let pendingVendorApplications = 0;
        let approvedVendors = 0;
        for (const row of vendorAppAgg) {
            if (row._id === 'pending')
                pendingVendorApplications = row.count;
            else if (row._id === 'approved')
                approvedVendors = row.count;
        }
        const w = withdrawalAgg[0] || {};
        revenueData = {
            totalPlatformRevenue: totals.total || 0,
            dailyRevenue: totals.daily || 0,
            weeklyRevenue: totals.weekly || 0,
            monthlyRevenue: totals.monthly || 0,
            yearlyRevenue: totals.yearly || 0,
            eventBookingsRevenue: ((_a = eventBookingsRevenue[0]) === null || _a === void 0 ? void 0 : _a.total) || 0,
            eventBookingsCount: ((_b = eventBookingsRevenue[0]) === null || _b === void 0 ? void 0 : _b.count) || 0,
            watchVideoRevenue: ((_c = watchVideoRevenue[0]) === null || _c === void 0 ? void 0 : _c.total) || 0,
            watchVideoCount: ((_d = watchVideoRevenue[0]) === null || _d === void 0 ? void 0 : _d.count) || 0,
        };
        vendorStats = {
            totalVendors: u.totalVendors || 0,
            pendingVendorApplications,
            approvedVendors,
            totalVendorPayouts: w.totalVendorPayouts || 0,
            pendingWithdrawals: w.pendingWithdrawals || 0,
        };
        userStats = {
            totalUsers: u.totalUsers || 0,
            totalCustomers: u.totalCustomers || 0,
            newUsersToday: u.newUsersToday || 0,
            newUsersThisMonth: u.newUsersThisMonth || 0,
        };
    }
    else if (isVendor) {
        revenueData = {
            walletBalance: (vendorWallet === null || vendorWallet === void 0 ? void 0 : vendorWallet.balance) || 0,
            pendingBalance: (vendorWallet === null || vendorWallet === void 0 ? void 0 : vendorWallet.pendingBalance) || 0,
            totalEarnings: (vendorWallet === null || vendorWallet === void 0 ? void 0 : vendorWallet.totalEarnings) || 0,
            totalWithdrawn: (vendorWallet === null || vendorWallet === void 0 ? void 0 : vendorWallet.totalWithdrawn) || 0,
            dailyEarnings: totals.daily || 0,
            weeklyEarnings: totals.weekly || 0,
            monthlyEarnings: totals.monthly || 0,
        };
    }
    const responsePayload = {
        role: user.role,
        contentStats: {
            totalMovies,
            totalEvents,
            totalWatchVideos,
            totalChannels,
            activeMovies,
            activeEvents,
            activeWatchVideos,
        },
        revenueData,
        vendorStats,
        userStats,
        serviceBreakdown: serviceBreakdown.reduce((acc, item) => {
            acc[item._id || 'other'] = { total: item.total, count: item.count };
            return acc;
        }, {}),
        monthlyTrend,
        dailyTrend,
        recentTransactions,
    };
    if (config_1.default.cache_enabled) {
        dashboardStatsCache.set(cacheKey, responsePayload);
        res.setHeader('X-Cache', 'MISS');
    }
    return (0, sendResponse_1.sendResponse)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: 'Dashboard stats retrieved successfully',
        data: responsePayload,
    });
}));
/**
 * Get all platform transactions for admin
 */
const getAllTransactions = (0, catchAsync_1.catchAsync)((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const user = req.user;
    if (!user || user.role !== 'admin') {
        return (0, sendResponse_1.sendResponse)(res, {
            statusCode: http_status_1.default.FORBIDDEN,
            success: false,
            message: 'Admin access required',
            data: null,
        });
    }
    const { page = 1, limit = 20, type, serviceType, status, startDate, endDate, sortBy = 'createdAt', sortOrder = 'desc' } = req.query;
    const query = {};
    if (type)
        query.type = type;
    if (serviceType)
        query.serviceType = serviceType;
    if (status)
        query.status = status;
    if (startDate || endDate) {
        query.createdAt = {};
        if (startDate)
            query.createdAt.$gte = new Date(startDate);
        if (endDate)
            query.createdAt.$lte = new Date(endDate);
    }
    const sortOptions = {};
    sortOptions[sortBy] = sortOrder === 'desc' ? -1 : 1;
    const skip = (Number(page) - 1) * Number(limit);
    const [transactions, total] = yield Promise.all([
        wallet_model_1.WalletTransaction.find(query)
            .populate('userId', 'name email role')
            .sort(sortOptions)
            .skip(skip)
            .limit(Number(limit))
            .lean(),
        wallet_model_1.WalletTransaction.countDocuments(query)
    ]);
    return (0, sendResponse_1.sendResponse)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: 'Transactions retrieved successfully',
        data: transactions,
        meta: {
            page: Number(page),
            limit: Number(limit),
            total,
            totalPages: Math.ceil(total / Number(limit))
        }
    });
}));
/**
 * Get watch video purchases/transactions
 */
const getVideoPurchases = (0, catchAsync_1.catchAsync)((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    var _a;
    const user = req.user;
    if (!user) {
        return (0, sendResponse_1.sendResponse)(res, {
            statusCode: http_status_1.default.UNAUTHORIZED,
            success: false,
            message: 'Unauthorized',
            data: null,
        });
    }
    const isAdmin = user.role === 'admin';
    const isVendor = user.role === 'vendor';
    const { page = 1, limit = 20, paymentStatus, startDate, endDate, sortBy = 'purchasedAt', sortOrder = 'desc' } = req.query;
    let query = {};
    if (isVendor) {
        // Get vendor's channel IDs
        const vendorChannels = yield watch_videos_model_1.Channel.find({ ownerId: user._id }).distinct('_id');
        // Get videos from vendor's channels
        const vendorVideos = yield watch_videos_model_1.WatchVideo.find({ channelId: { $in: vendorChannels } }).distinct('_id');
        query.videoId = { $in: vendorVideos };
    }
    if (paymentStatus)
        query.paymentStatus = paymentStatus;
    if (startDate || endDate) {
        query.purchasedAt = {};
        if (startDate)
            query.purchasedAt.$gte = new Date(startDate);
        if (endDate)
            query.purchasedAt.$lte = new Date(endDate);
    }
    const sortOptions = {};
    sortOptions[sortBy] = sortOrder === 'desc' ? -1 : 1;
    const skip = (Number(page) - 1) * Number(limit);
    const [purchases, total, revenueData] = yield Promise.all([
        watch_videos_model_1.VideoPurchase.find(query)
            .populate('videoId', 'title thumbnailUrl channelId')
            .populate('userId', 'name email')
            .sort(sortOptions)
            .skip(skip)
            .limit(Number(limit))
            .lean(),
        watch_videos_model_1.VideoPurchase.countDocuments(query),
        watch_videos_model_1.VideoPurchase.aggregate([
            { $match: Object.assign(Object.assign({}, query), { paymentStatus: 'completed' }) },
            { $group: { _id: null, total: { $sum: '$amount' } } }
        ])
    ]);
    return (0, sendResponse_1.sendResponse)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: 'Video purchases retrieved successfully',
        data: purchases,
        meta: {
            page: Number(page),
            limit: Number(limit),
            total,
            totalPages: Math.ceil(total / Number(limit)),
            totalRevenue: ((_a = revenueData[0]) === null || _a === void 0 ? void 0 : _a.total) || 0
        }
    });
}));
/**
 * Get vendor registrations and payments
 */
const getVendorRegistrations = (0, catchAsync_1.catchAsync)((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    var _a, _b;
    const user = req.user;
    if (!user || user.role !== 'admin') {
        return (0, sendResponse_1.sendResponse)(res, {
            statusCode: http_status_1.default.FORBIDDEN,
            success: false,
            message: 'Admin access required',
            data: null,
        });
    }
    const { page = 1, limit = 20, status, startDate, endDate, sortBy = 'createdAt', sortOrder = 'desc' } = req.query;
    const query = {};
    if (status)
        query.status = status;
    if (startDate || endDate) {
        query.createdAt = {};
        if (startDate)
            query.createdAt.$gte = new Date(startDate);
        if (endDate)
            query.createdAt.$lte = new Date(endDate);
    }
    const sortOptions = {};
    sortOptions[sortBy] = sortOrder === 'desc' ? -1 : 1;
    const skip = (Number(page) - 1) * Number(limit);
    const [applications, total, paymentStats] = yield Promise.all([
        vendor_model_1.VendorApplication.find(query)
            .sort(sortOptions)
            .skip(skip)
            .limit(Number(limit))
            .lean(),
        vendor_model_1.VendorApplication.countDocuments(query),
        vendor_model_1.VendorApplication.aggregate([
            { $match: { 'paymentInfo.status': 'completed' } },
            { $group: { _id: null, total: { $sum: '$paymentInfo.amount' }, count: { $sum: 1 } } }
        ]),
    ]);
    return (0, sendResponse_1.sendResponse)(res, {
        statusCode: http_status_1.default.OK,
        success: true,
        message: 'Vendor registrations retrieved successfully',
        data: applications,
        meta: {
            page: Number(page),
            limit: Number(limit),
            total,
            totalPages: Math.ceil(total / Number(limit)),
            totalPayments: ((_a = paymentStats[0]) === null || _a === void 0 ? void 0 : _a.total) || 0,
            paidCount: ((_b = paymentStats[0]) === null || _b === void 0 ? void 0 : _b.count) || 0
        }
    });
}));
exports.DashboardController = {
    getDashboardStats,
    getAllTransactions,
    getVideoPurchases,
    getVendorRegistrations,
};
