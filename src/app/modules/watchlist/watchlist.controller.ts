import { Request, Response } from "express";
import httpStatus from "http-status";
import { isValidObjectId, Types } from "mongoose";
import { catchAsync } from "../../utils/catchAsync";
import { sendResponse } from "../../utils/sendResponse";
import { userInterface } from "../../middlewares/userInterface";
import { Watchlist } from "./watchlist.model";
import { WatchVideo } from "../watch-videos/watch-videos.model";
import Movie from "../movies/movies.model";
import Event from "../events/events.model";

const ITEM_TYPES = ["watch-video", "movie", "event"];

const isValidItem = (itemType: unknown, itemId: unknown) =>
  ITEM_TYPES.includes(String(itemType)) && isValidObjectId(itemId);

// Add item to watchlist
const addToWatchlist = catchAsync(async (req: Request, res: Response) => {
  const user = (req as userInterface).user;
  const { itemType, itemId } = req.body;

  if (!user) {
    return sendResponse(res, {
      statusCode: httpStatus.UNAUTHORIZED,
      success: false,
      message: "Please login to add items to watchlist",
      data: null,
    });
  }

  if (!isValidItem(itemType, itemId)) {
    return sendResponse(res, {
      statusCode: httpStatus.BAD_REQUEST,
      success: false,
      message: "Invalid itemType or itemId",
      data: null,
    });
  }

  // Check if item already exists in watchlist & verify referenced item exists (in parallel)
  const [existingItem, itemExists] = await Promise.all([
    Watchlist.exists({ userId: user._id, itemType, itemId }),
    itemType === "watch-video"
      ? WatchVideo.exists({ _id: itemId })
      : itemType === "movie"
        ? Movie.exists({ _id: itemId })
        : itemType === "event"
          ? Event.exists({ _id: itemId })
          : Promise.resolve(null),
  ]);

  if (existingItem) {
    return sendResponse(res, {
      statusCode: httpStatus.BAD_REQUEST,
      success: false,
      message: "Item already in watchlist",
      data: null,
    });
  }

  if (!itemExists) {
    return sendResponse(res, {
      statusCode: httpStatus.NOT_FOUND,
      success: false,
      message: "Item not found",
      data: null,
    });
  }

  // upsert: double click par duplicate key error nahi aayega
  const watchlistItem = await Watchlist.findOneAndUpdate(
    { userId: user._id, itemType, itemId },
    { $setOnInsert: { userId: user._id, itemType, itemId } },
    { upsert: true, new: true },
  );

  return sendResponse(res, {
    statusCode: httpStatus.CREATED,
    success: true,
    message: "Added to watchlist successfully",
    data: watchlistItem,
  });
});

// Remove item from watchlist
const removeFromWatchlist = catchAsync(async (req: Request, res: Response) => {
  const user = (req as userInterface).user;
  const { itemType, itemId } = req.body;

  if (!user) {
    return sendResponse(res, {
      statusCode: httpStatus.UNAUTHORIZED,
      success: false,
      message: "Unauthorized",
      data: null,
    });
  }

  if (!isValidItem(itemType, itemId)) {
    return sendResponse(res, {
      statusCode: httpStatus.BAD_REQUEST,
      success: false,
      message: "Invalid itemType or itemId",
      data: null,
    });
  }

  const result = await Watchlist.findOneAndDelete({
    userId: user._id,
    itemType,
    itemId,
  });

  if (!result) {
    return sendResponse(res, {
      statusCode: httpStatus.NOT_FOUND,
      success: false,
      message: "Item not found in watchlist",
      data: null,
    });
  }

  return sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Removed from watchlist successfully",
    data: null,
  });
});

// Check if item is in watchlist
const checkWatchlistStatus = catchAsync(async (req: Request, res: Response) => {
  const user = (req as userInterface).user;
  const { itemType, itemId } = req.params as {
    itemType: "watch-video" | "movie" | "event";
    itemId: string;
  };

  if (!user) {
    return sendResponse(res, {
      statusCode: httpStatus.OK,
      success: true,
      message: "Watchlist status retrieved",
      data: { inWatchlist: false },
    });
  }

  if (!isValidItem(itemType, itemId)) {
    return sendResponse(res, {
      statusCode: httpStatus.BAD_REQUEST,
      success: false,
      message: "Invalid itemType or itemId",
      data: null,
    });
  }

  const item = await Watchlist.exists({
    userId: user._id,
    itemType,
    itemId,
  });

  return sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Watchlist status retrieved",
    data: { inWatchlist: !!item },
  });
});

// Get user's watchlist
const getUserWatchlist = catchAsync(async (req: Request, res: Response) => {
  const user = (req as userInterface).user;
  const { itemType } = req.query;
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));

  if (!user) {
    return sendResponse(res, {
      statusCode: httpStatus.UNAUTHORIZED,
      success: false,
      message: "Unauthorized",
      data: null,
    });
  }

  const query: any = { userId: user._id };
  if (itemType) {
    query.itemType = itemType;
  }

  const skip = (page - 1) * limit;

  const [items, total] = await Promise.all([
    Watchlist.find(query).sort({ addedAt: -1 }).skip(skip).limit(limit).lean(),
    Watchlist.countDocuments(query),
  ]);

  // Batch populate items by type (replaces N+1 findById calls with <= 3 $in queries)
  const videoIds: any[] = [];
  const movieIds: any[] = [];
  const eventIds: any[] = [];

  for (const item of items) {
    if (item.itemType === "watch-video") videoIds.push(item.itemId);
    else if (item.itemType === "movie") movieIds.push(item.itemId);
    else if (item.itemType === "event") eventIds.push(item.itemId);
  }

  const [videos, movies, events] = await Promise.all([
    videoIds.length > 0
      ? WatchVideo.find({ _id: { $in: videoIds } })
          .select(
            "title thumbnailUrl posterUrl duration videoType genres isFree channelId viewCount likeCount",
          )
          .populate("channelId", "name logoUrl isVerified")
          .lean()
      : Promise.resolve([]),
    movieIds.length > 0
      ? Movie.find({ _id: { $in: movieIds } })
          .select(
            "title posterUrl backdropUrl shortDesc description genres releaseDate rating uaCertification duration languages",
          )
          .lean()
      : Promise.resolve([]),
    eventIds.length > 0
      ? Event.find({ _id: { $in: eventIds } })
          .select(
            "title posterImage bannerImage shortDescription eventDate location category",
          )
          .lean()
      : Promise.resolve([]),
  ]);

  const videoMap = new Map<string, any>();
  for (const v of videos) videoMap.set(String((v as any)._id), v);

  const movieMap = new Map<string, any>();
  for (const m of movies) movieMap.set(String((m as any)._id), m);

  const eventMap = new Map<string, any>();
  for (const e of events) eventMap.set(String((e as any)._id), e);

  // Re-assemble in exact original order and drop items whose target was deleted
  const validItems = items
    .map((item) => {
      const idStr = String(item.itemId);
      let populatedItem = null;
      if (item.itemType === "watch-video") {
        populatedItem = videoMap.get(idStr) ?? null;
      } else if (item.itemType === "movie") {
        populatedItem = movieMap.get(idStr) ?? null;
      } else if (item.itemType === "event") {
        populatedItem = eventMap.get(idStr) ?? null;
      }
      return {
        _id: item._id,
        itemType: item.itemType,
        addedAt: item.addedAt,
        item: populatedItem,
      };
    })
    .filter((entry) => entry.item !== null);

  return sendResponse(res, {
    statusCode: httpStatus.OK,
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
});

// Get watchlist counts by type
const getWatchlistCounts = catchAsync(async (req: Request, res: Response) => {
  const user = (req as userInterface).user;

  if (!user) {
    return sendResponse(res, {
      statusCode: httpStatus.UNAUTHORIZED,
      success: false,
      message: "Unauthorized",
      data: null,
    });
  }

  const grouped = await Watchlist.aggregate([
    { $match: { userId: new Types.ObjectId(user._id) } },
    { $group: { _id: "$itemType", count: { $sum: 1 } } },
  ]);

  let watchVideosCount = 0;
  let moviesCount = 0;
  let eventsCount = 0;
  for (const g of grouped) {
    if (g._id === "watch-video") watchVideosCount = g.count;
    else if (g._id === "movie") moviesCount = g.count;
    else if (g._id === "event") eventsCount = g.count;
  }

  return sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Watchlist counts retrieved",
    data: {
      watchVideos: watchVideosCount,
      movies: moviesCount,
      events: eventsCount,
      total: watchVideosCount + moviesCount + eventsCount,
    },
  });
});

export const WatchlistController = {
  addToWatchlist,
  removeFromWatchlist,
  checkWatchlistStatus,
  getUserWatchlist,
  getWatchlistCounts,
};
