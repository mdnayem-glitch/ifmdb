import { Request, Response } from 'express';
import httpStatus from 'http-status';
import mongoose from 'mongoose';
import { LRUCache } from 'lru-cache';
import config from '../../config';
import { catchAsync } from '../../utils/catchAsync';
import { sendResponse } from '../../utils/sendResponse';
import { userInterface } from '../../middlewares/userInterface';

// Short-TTL per-user cache for heavy dashboard stats (30s)
const dashboardStatsCache = new LRUCache<string, Record<string, any>>({
  max: 500,
  ttl: Number(process.env.DASHBOARD_CACHE_TTL_MS || 30_000),
});

export const invalidateDashboardCache = (): void => {
  dashboardStatsCache.clear();
};

// Import models
import Movie from '../movies/movies.model';
import Event from '../events/events.model';
import { EventBooking } from '../events/event-booking.model';
import { WatchVideo, VideoPurchase, Channel } from '../watch-videos/watch-videos.model';
import { Wallet, WalletTransaction, WithdrawalRequest } from '../wallet/wallet.model';
import { VendorApplication } from '../vendor/vendor.model';
import { User } from '../auth/auth.model';

/**
 * Get comprehensive dashboard stats
 * Admin sees full platform data, Vendor sees only their data
 */
const getDashboardStats = catchAsync(async (req: Request, res: Response) => {
  const user = (req as userInterface).user;
  
  if (!user) {
    return sendResponse(res, {
      statusCode: httpStatus.UNAUTHORIZED,
      success: false,
      message: 'Unauthorized',
      data: null,
    });
  }

  const isAdmin = user.role === 'admin';
  const isVendor = user.role === 'vendor';
  const userId = user._id;

  const cacheKey = `${user.role}:${String(userId)}`;
  if (config.cache_enabled) {
    const cached = dashboardStatsCache.get(cacheKey);
    if (cached) {
      res.setHeader('X-Cache', 'HIT');
      return sendResponse(res, {
        statusCode: httpStatus.OK,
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
    ? await Channel.find({ ownerId: userId }).distinct('_id')
    : [];

  const videoFilter = isAdmin ? {} : { channelId: { $in: vendorChannelIds } };
  const userObjectId = new mongoose.Types.ObjectId(userId);
  const txBaseMatch: Record<string, any> = {
    type: isAdmin ? 'platform_fee' : { $in: ['credit', 'pending_credit'] },
    status: 'completed',
    ...(isVendor ? { userId: userObjectId } : {}),
  };
  const sumField = isAdmin ? '$amount' : '$netAmount';

  // Run all dashboard queries in a single parallel batch with $facet consolidation
  const [
    totalMovies,
    totalEvents,
    totalWatchVideos,
    totalChannels,
    activeMovies,
    activeEvents,
    activeWatchVideos,
    txFacetResult,
    recentTransactions,
    adminExtra,
    vendorWallet,
  ] = await Promise.all([
    Movie.countDocuments(isAdmin ? {} : { vendorId: userId }),
    Event.countDocuments(isAdmin ? {} : { vendorId: userId }),
    WatchVideo.countDocuments(videoFilter),
    Channel.countDocuments(isVendor ? { ownerId: userId } : {}),
    Movie.countDocuments(
      isAdmin
        ? { isActive: true, status: 'released' }
        : { vendorId: userId, isActive: true, status: 'released' },
    ),
    Event.countDocuments(
      isAdmin
        ? { isActive: true, status: { $in: ['upcoming', 'ongoing'] } }
        : { vendorId: userId, isActive: true, status: { $in: ['upcoming', 'ongoing'] } },
    ),
    WatchVideo.countDocuments(
      isAdmin ? { isActive: true } : { channelId: { $in: vendorChannelIds }, isActive: true },
    ),
    WalletTransaction.aggregate([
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
      ? WalletTransaction.find({ type: 'platform_fee', status: 'completed' })
          .populate('userId', 'name email')
          .sort({ createdAt: -1 })
          .limit(10)
          .lean()
      : isVendor
        ? WalletTransaction.find({ userId, status: 'completed' })
            .sort({ createdAt: -1 })
            .limit(10)
            .lean()
        : Promise.resolve([]),
    isAdmin
      ? Promise.all([
          EventBooking.aggregate([
            { $match: { paymentStatus: 'completed' } },
            { $group: { _id: null, total: { $sum: '$finalAmount' }, count: { $sum: 1 } } },
          ]),
          VideoPurchase.aggregate([
            { $match: { paymentStatus: 'completed' } },
            { $group: { _id: null, total: { $sum: '$amount' }, count: { $sum: 1 } } },
          ]),
          User.aggregate([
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
          VendorApplication.aggregate([
            { $match: { status: { $in: ['pending', 'approved'] } } },
            { $group: { _id: '$status', count: { $sum: 1 } } },
          ]),
          WithdrawalRequest.aggregate([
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
    isVendor ? Wallet.findOne({ userId }).lean() : Promise.resolve(null),
  ]);

  const txFacet = txFacetResult[0] || {
    totals: [],
    serviceBreakdown: [],
    monthlyTrend: [],
    dailyTrend: [],
  };
  const totals = txFacet.totals[0] || {};
  const serviceBreakdown: any[] = txFacet.serviceBreakdown || [];
  const monthlyTrend: any[] = txFacet.monthlyTrend || [];
  const dailyTrend: any[] = txFacet.dailyTrend || [];

  let revenueData: any = {};
  let vendorStats: any = {};
  let userStats: any = {};

  if (isAdmin && adminExtra) {
    const [
      eventBookingsRevenue,
      watchVideoRevenue,
      userAgg,
      vendorAppAgg,
      withdrawalAgg,
    ] = adminExtra;

    const u = userAgg[0] || {};
    let pendingVendorApplications = 0;
    let approvedVendors = 0;
    for (const row of vendorAppAgg) {
      if (row._id === 'pending') pendingVendorApplications = row.count;
      else if (row._id === 'approved') approvedVendors = row.count;
    }
    const w = withdrawalAgg[0] || {};

    revenueData = {
      totalPlatformRevenue: totals.total || 0,
      dailyRevenue: totals.daily || 0,
      weeklyRevenue: totals.weekly || 0,
      monthlyRevenue: totals.monthly || 0,
      yearlyRevenue: totals.yearly || 0,
      eventBookingsRevenue: eventBookingsRevenue[0]?.total || 0,
      eventBookingsCount: eventBookingsRevenue[0]?.count || 0,
      watchVideoRevenue: watchVideoRevenue[0]?.total || 0,
      watchVideoCount: watchVideoRevenue[0]?.count || 0,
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
  } else if (isVendor) {
    revenueData = {
      walletBalance: (vendorWallet as any)?.balance || 0,
      pendingBalance: (vendorWallet as any)?.pendingBalance || 0,
      totalEarnings: (vendorWallet as any)?.totalEarnings || 0,
      totalWithdrawn: (vendorWallet as any)?.totalWithdrawn || 0,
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
    serviceBreakdown: serviceBreakdown.reduce((acc: any, item: any) => {
      acc[item._id || 'other'] = { total: item.total, count: item.count };
      return acc;
    }, {}),
    monthlyTrend,
    dailyTrend,
    recentTransactions,
  };

  if (config.cache_enabled) {
    dashboardStatsCache.set(cacheKey, responsePayload);
    res.setHeader('X-Cache', 'MISS');
  }

  return sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: 'Dashboard stats retrieved successfully',
    data: responsePayload,
  });
});

/**
 * Get all platform transactions for admin
 */
const getAllTransactions = catchAsync(async (req: Request, res: Response) => {
  const user = (req as userInterface).user;
  
  if (!user || user.role !== 'admin') {
    return sendResponse(res, {
      statusCode: httpStatus.FORBIDDEN,
      success: false,
      message: 'Admin access required',
      data: null,
    });
  }

  const {
    page = 1,
    limit = 20,
    type,
    serviceType,
    status,
    startDate,
    endDate,
    sortBy = 'createdAt',
    sortOrder = 'desc'
  } = req.query;

  const query: any = {};
  if (type) query.type = type;
  if (serviceType) query.serviceType = serviceType;
  if (status) query.status = status;
  
  if (startDate || endDate) {
    query.createdAt = {};
    if (startDate) query.createdAt.$gte = new Date(startDate as string);
    if (endDate) query.createdAt.$lte = new Date(endDate as string);
  }

  const sortOptions: any = {};
  sortOptions[sortBy as string] = sortOrder === 'desc' ? -1 : 1;

  const skip = (Number(page) - 1) * Number(limit);

  const [transactions, total] = await Promise.all([
    WalletTransaction.find(query)
      .populate('userId', 'name email role')
      .sort(sortOptions)
      .skip(skip)
      .limit(Number(limit))
      .lean(),
    WalletTransaction.countDocuments(query)
  ]);

  return sendResponse(res, {
    statusCode: httpStatus.OK,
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
});

/**
 * Get watch video purchases/transactions
 */
const getVideoPurchases = catchAsync(async (req: Request, res: Response) => {
  const user = (req as userInterface).user;
  
  if (!user) {
    return sendResponse(res, {
      statusCode: httpStatus.UNAUTHORIZED,
      success: false,
      message: 'Unauthorized',
      data: null,
    });
  }

  const isAdmin = user.role === 'admin';
  const isVendor = user.role === 'vendor';

  const {
    page = 1,
    limit = 20,
    paymentStatus,
    startDate,
    endDate,
    sortBy = 'purchasedAt',
    sortOrder = 'desc'
  } = req.query;

  let query: any = {};
  
  if (isVendor) {
    // Get vendor's channel IDs
    const vendorChannels = await Channel.find({ ownerId: user._id }).distinct('_id');
    // Get videos from vendor's channels
    const vendorVideos = await WatchVideo.find({ channelId: { $in: vendorChannels } }).distinct('_id');
    query.videoId = { $in: vendorVideos };
  }

  if (paymentStatus) query.paymentStatus = paymentStatus;
  
  if (startDate || endDate) {
    query.purchasedAt = {};
    if (startDate) query.purchasedAt.$gte = new Date(startDate as string);
    if (endDate) query.purchasedAt.$lte = new Date(endDate as string);
  }

  const sortOptions: any = {};
  sortOptions[sortBy as string] = sortOrder === 'desc' ? -1 : 1;

  const skip = (Number(page) - 1) * Number(limit);

  const [purchases, total, revenueData] = await Promise.all([
    VideoPurchase.find(query)
      .populate('videoId', 'title thumbnailUrl channelId')
      .populate('userId', 'name email')
      .sort(sortOptions)
      .skip(skip)
      .limit(Number(limit))
      .lean(),
    VideoPurchase.countDocuments(query),
    VideoPurchase.aggregate([
      { $match: { ...query, paymentStatus: 'completed' } },
      { $group: { _id: null, total: { $sum: '$amount' } } }
    ])
  ]);

  return sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: 'Video purchases retrieved successfully',
    data: purchases,
    meta: {
      page: Number(page),
      limit: Number(limit),
      total,
      totalPages: Math.ceil(total / Number(limit)),
      totalRevenue: revenueData[0]?.total || 0
    }
  });
});

/**
 * Get vendor registrations and payments
 */
const getVendorRegistrations = catchAsync(async (req: Request, res: Response) => {
  const user = (req as userInterface).user;
  
  if (!user || user.role !== 'admin') {
    return sendResponse(res, {
      statusCode: httpStatus.FORBIDDEN,
      success: false,
      message: 'Admin access required',
      data: null,
    });
  }

  const {
    page = 1,
    limit = 20,
    status,
    startDate,
    endDate,
    sortBy = 'createdAt',
    sortOrder = 'desc'
  } = req.query;

  const query: any = {};
  if (status) query.status = status;
  
  if (startDate || endDate) {
    query.createdAt = {};
    if (startDate) query.createdAt.$gte = new Date(startDate as string);
    if (endDate) query.createdAt.$lte = new Date(endDate as string);
  }

  const sortOptions: any = {};
  sortOptions[sortBy as string] = sortOrder === 'desc' ? -1 : 1;

  const skip = (Number(page) - 1) * Number(limit);

  const [applications, total, paymentStats] = await Promise.all([
    VendorApplication.find(query)
      .sort(sortOptions)
      .skip(skip)
      .limit(Number(limit))
      .lean(),
    VendorApplication.countDocuments(query),
    VendorApplication.aggregate([
      { $match: { 'paymentInfo.status': 'completed' } },
      { $group: { _id: null, total: { $sum: '$paymentInfo.amount' }, count: { $sum: 1 } } }
    ]),
  ]);

  return sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: 'Vendor registrations retrieved successfully',
    data: applications,
    meta: {
      page: Number(page),
      limit: Number(limit),
      total,
      totalPages: Math.ceil(total / Number(limit)),
      totalPayments: paymentStats[0]?.total || 0,
      paidCount: paymentStats[0]?.count || 0
    }
  });
});

export const DashboardController = {
  getDashboardStats,
  getAllTransactions,
  getVideoPurchases,
  getVendorRegistrations,
};
