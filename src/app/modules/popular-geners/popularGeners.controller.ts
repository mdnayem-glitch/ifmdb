import { NextFunction, Request, Response } from "express";
import mongoose from "mongoose";
import { PopularGeners } from "./popularGeners.model";
import {
  popularGenersValidation,
  updatePopularGenersValidation,
} from "./popularGeners.validation";
import { formatISTTimestamps, formatISTTimestampsList } from "../../utils/lean";

const notFound = (res: Response) =>
  res.status(404).json({
    success: false,
    statusCode: 404,
    message: "Popular gener not found",
  });

const invalidId = (res: Response) =>
  res.status(400).json({
    success: false,
    statusCode: 400,
    message: "Invalid id",
  });

// Cloudinary multer puts the hosted URL on file.path
const getImageUrl = (req: Request) =>
  (req.file as any)?.path as string | undefined;

// PUBLIC: list, in the order the cards were added.
// Only non-inactive cards, unless ?all=true (used by the admin panel).
// $ne keeps older cards that don't have a status field yet.
export const getPopularGenerss = async (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  try {
    const filter =
      req.query.all === "true" ? {} : { status: { $ne: "inactive" } };

    const geners = formatISTTimestampsList(
      await PopularGeners.find(filter)
        .sort({ createdAt: 1 })
        .lean({ defaults: true }),
    );
    res.json({
      success: true,
      statusCode: 200,
      message: "Popular geners retrieved successfully",
      data: geners,
    });
  } catch (error) {
    next(error);
  }
};

// PUBLIC: single
export const getPopularGenersById = async (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) return invalidId(res);

    const gener = formatISTTimestamps(
      await PopularGeners.findById(id).lean({ defaults: true }),
    );
    if (!gener) return notFound(res);

    res.json({
      success: true,
      statusCode: 200,
      message: "Popular gener retrieved successfully",
      data: gener,
    });
  } catch (error) {
    next(error);
  }
};

// ADMIN: create (title + image required, status optional)
export const createPopularGeners = async (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  try {
    const validated = popularGenersValidation.parse({
      title: req.body?.title,
      img: getImageUrl(req),
      status: req.body?.status || undefined,
    });
    const gener = await PopularGeners.create(validated);

    res.status(201).json({
      success: true,
      statusCode: 201,
      message: "Popular gener created successfully",
      data: gener,
    });
  } catch (error) {
    next(error);
  }
};

// ADMIN: update title / status / image (image optional)
export const updatePopularGeners = async (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) return invalidId(res);

    const validated = updatePopularGenersValidation.parse({
      title: req.body?.title,
      img: getImageUrl(req),
      status: req.body?.status,
    });

    // drop undefined fields so they don't overwrite existing values
    const updates = Object.fromEntries(
      Object.entries(validated).filter(([, v]) => v !== undefined),
    );

    const gener = await PopularGeners.findByIdAndUpdate(id, updates, {
      new: true,
      runValidators: true,
    });
    if (!gener) return notFound(res);

    res.json({
      success: true,
      statusCode: 200,
      message: "Popular gener updated successfully",
      data: gener,
    });
  } catch (error) {
    next(error);
  }
};

// ADMIN: delete
export const deletePopularGeners = async (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) return invalidId(res);

    const gener = await PopularGeners.findByIdAndDelete(id);
    if (!gener) return notFound(res);

    res.json({
      success: true,
      statusCode: 200,
      message: "Popular gener deleted successfully",
      data: gener,
    });
  } catch (error) {
    next(error);
  }
};
