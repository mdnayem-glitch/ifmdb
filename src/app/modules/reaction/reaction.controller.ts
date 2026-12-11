import { Request, Response } from "express";
import httpStatus from "http-status";
import { isValidObjectId } from "mongoose";
import { catchAsync } from "../../utils/catchAsync";
import { sendResponse } from "../../utils/sendResponse";
import Movie from "../movies/movies.model";
import { WatchVideo } from "../watch-videos/watch-videos.model";
import { Reaction } from "./reaction.model";

const fail = (res: Response, statusCode: number, message: string) =>
  sendResponse(res, { statusCode, success: false, message, data: null });

const isValidVisitor = (id: unknown): id is string =>
  typeof id === "string" && id.length >= 8 && id.length <= 64;

// Total likes / dislikes + is browser ka reaction
const getSummary = async (movieId: string, visitorId: string) => {
  const [likes, dislikes, mine] = await Promise.all([
    Reaction.countDocuments({ movieId, type: "like" }),
    Reaction.countDocuments({ movieId, type: "dislike" }),
    Reaction.findOne({ movieId, visitorId }),
  ]);

  return { likes, dislikes, myReaction: mine?.type ?? null };
};

const getReaction = catchAsync(async (req: Request, res: Response) => {
  const movieId = String(req.params.movieId);
  const { visitorId } = req.query;

  if (!isValidObjectId(movieId) || !isValidVisitor(visitorId)) {
    return fail(res, httpStatus.BAD_REQUEST, "Invalid movieId or visitorId");
  }

  return sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Reaction retrieved",
    data: await getSummary(movieId, visitorId),
  });
});

// type: 'like' | 'dislike' | null (null = reaction hatao)
const setReaction = catchAsync(async (req: Request, res: Response) => {
  const movieId = String(req.params.movieId);
  const { visitorId, type } = req.body;

  if (
    !isValidObjectId(movieId) ||
    !isValidVisitor(visitorId) ||
    ![null, "like", "dislike"].includes(type)
  ) {
    return fail(res, httpStatus.BAD_REQUEST, "Invalid request");
  }

  if (type === null) {
    await Reaction.deleteOne({ movieId, visitorId });
  } else {
    // movieId mein movie ya watch-video, dono ki ID aa sakti hai
    const exists =
      (await Movie.exists({ _id: movieId })) ||
      (await WatchVideo.exists({ _id: movieId }));
    if (!exists) return fail(res, httpStatus.NOT_FOUND, "Item not found");
    await Reaction.updateOne(
      { movieId, visitorId },
      { type },
      { upsert: true },
    );
  }

  return sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Reaction saved",
    data: await getSummary(movieId, visitorId),
  });
});

export const ReactionController = { getReaction, setReaction };
