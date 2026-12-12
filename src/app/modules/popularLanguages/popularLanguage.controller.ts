import { NextFunction, Request, Response } from "express";
import mongoose from "mongoose";
import { PopularLanguage } from "./popularLanguage.model";
import {
  popularLanguageValidation,
  updatePopularLanguageValidation,
} from "./popularLanguage.validation";
import { formatISTTimestamps, formatISTTimestampsList } from "../../utils/lean";

const notFound = (res: Response) =>
  res.status(404).json({
    success: false,
    statusCode: 404,
    message: "Popular language not found",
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
export const getPopularLanguages = async (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  try {
    const filter =
      req.query.all === "true" ? {} : { status: { $ne: "inactive" } };

    const languages = formatISTTimestampsList(
      await PopularLanguage.find(filter)
        .sort({ createdAt: 1 })
        .lean({ defaults: true }),
    );
    res.json({
      success: true,
      statusCode: 200,
      message: "Popular languages retrieved successfully",
      data: languages,
    });
  } catch (error) {
    next(error);
  }
};

// PUBLIC: single
export const getPopularLanguageById = async (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) return invalidId(res);

    const language = formatISTTimestamps(
      await PopularLanguage.findById(id).lean({ defaults: true }),
    );
    if (!language) return notFound(res);

    res.json({
      success: true,
      statusCode: 200,
      message: "Popular language retrieved successfully",
      data: language,
    });
  } catch (error) {
    next(error);
  }
};

// ADMIN: create (title + image required, status optional)
export const createPopularLanguage = async (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  try {
    const validated = popularLanguageValidation.parse({
      title: req.body?.title,
      img: getImageUrl(req),
      status: req.body?.status || undefined,
    });
    const language = await PopularLanguage.create(validated);

    res.status(201).json({
      success: true,
      statusCode: 201,
      message: "Popular language created successfully",
      data: language,
    });
  } catch (error) {
    next(error);
  }
};

// ADMIN: update title / status / image (image optional)
export const updatePopularLanguage = async (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) return invalidId(res);

    const validated = updatePopularLanguageValidation.parse({
      title: req.body?.title,
      img: getImageUrl(req),
      status: req.body?.status,
    });

    // drop undefined fields so they don't overwrite existing values
    const updates = Object.fromEntries(
      Object.entries(validated).filter(([, v]) => v !== undefined),
    );

    const language = await PopularLanguage.findByIdAndUpdate(id, updates, {
      new: true,
      runValidators: true,
    });
    if (!language) return notFound(res);

    res.json({
      success: true,
      statusCode: 200,
      message: "Popular language updated successfully",
      data: language,
    });
  } catch (error) {
    next(error);
  }
};

// ADMIN: delete
export const deletePopularLanguage = async (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) return invalidId(res);

    const language = await PopularLanguage.findByIdAndDelete(id);
    if (!language) return notFound(res);

    res.json({
      success: true,
      statusCode: 200,
      message: "Popular language deleted successfully",
      data: language,
    });
  } catch (error) {
    next(error);
  }
};
