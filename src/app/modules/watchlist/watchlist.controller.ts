import { Request, Response } from "express";
import httpStatus from "http-status";
import { isValidObjectId } from "mongoose";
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

  // Check if item already exists in watchlist
  const existingItem = await Watchlist.findOne({
    userId: user._id,
    itemType,
    itemId,
  });

  if (existingItem) {
    return sendResponse(res, {
      statusCode: httpStatus.BAD_REQUEST,
      success: false,
      message: "Item already in watchlist",
      data: null,
    });
  }

  // Verify item exists
  let itemExists = false;
  if (itemType === "watch-video") {
    itemExists = !!(await WatchVideo.findById(itemId));
  } else if (itemType === "movie") {
    itemExists = !!(await Movie.findById(itemId));
  } else if (itemType === "event") {
    itemExists = !!(await Event.findById(itemId));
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

  const item = await Watchlist.findOne({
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
    Watchlist.find(query).sort({ addedAt: -1 }).skip(skip).limit(limit),
    Watchlist.countDocuments(query),
  ]);

  // Populate items based on type
  const populatedItems = await Promise.all(
    items.map(async (item) => {
      let populatedItem = null;

      if (item.itemType === "watch-video") {
        populatedItem = await WatchVideo.findById(item.itemId)
          .select(
            "title thumbnailUrl posterUrl duration videoType genres isFree channelId viewCount likeCount",
          )
          .populate("channelId", "name logoUrl isVerified");
      } else if (item.itemType === "movie") {
        populatedItem = await Movie.findById(item.itemId).select(
          "title posterUrl backdropUrl shortDesc description genres releaseDate rating uaCertification duration languages",
        );
      } else if (item.itemType === "event") {
        populatedItem = await Event.findById(item.itemId).select(
          "title posterImage bannerImage shortDescription eventDate location category",
        );
      }

      return {
        _id: item._id,
        itemType: item.itemType,
        addedAt: item.addedAt,
        item: populatedItem,
      };
    }),
  );

  // Filter out items where the referenced item no longer exists
  const validItems = populatedItems.filter((item) => item.item !== null);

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

  const [watchVideosCount, moviesCount, eventsCount] = await Promise.all([
    Watchlist.countDocuments({ userId: user._id, itemType: "watch-video" }),
    Watchlist.countDocuments({ userId: user._id, itemType: "movie" }),
    Watchlist.countDocuments({ userId: user._id, itemType: "event" }),
  ]);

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
