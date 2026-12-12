import { Request, Response, NextFunction } from "express";
import { Advertise } from "./advertise.model";
import { formatISTTimestamps, formatISTTimestampsList } from "../../utils/lean";
import {
  advertiseCreateValidation,
  advertiseUpdateValidation,
} from "./advertise.validation";
import { appError } from "../../errors/appError";

export const createAdvertise = async (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  try {
    if (!req.file) return next(new appError("Image is required", 400));

    const { title, subtitle, badge, btntext, status, link } = req.body;

    const validated = advertiseCreateValidation.parse({
      title,
      subtitle,
      badge,
      btntext,
      image: req.file.path, // set by the cloudinary middleware
      status: status || undefined,
      link: link || undefined,
    });

    const ad = await Advertise.create(validated);

    res.status(201).json({
      success: true,
      statusCode: 201,
      message: "Advertisement created successfully",
      data: ad,
    });
  } catch (error) {
    next(error);
  }
};

export const getAllAdvertisements = async (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  try {
    const ads = formatISTTimestampsList(
      await Advertise.find({ isDeleted: false })
        .sort({
          createdAt: -1,
        })
        .lean({ defaults: true }),
    );
    res.json({
      success: true,
      statusCode: 200,
      message: "Advertisements retrieved successfully",
      data: ads,
    });
  } catch (error) {
    next(error);
  }
};

export const getAdvertiseById = async (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  try {
    const ad = formatISTTimestamps(
      await Advertise.findOne({
        _id: req.params.id,
        isDeleted: false,
      }).lean({ defaults: true }),
    );
    if (!ad) return next(new appError("Advertisement not found", 404));

    res.json({
      success: true,
      statusCode: 200,
      message: "Advertisement retrieved successfully",
      data: ad,
    });
  } catch (error) {
    next(error);
  }
};

export const updateAdvertiseById = async (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  try {
    const ad = await Advertise.findOne({
      _id: req.params.id,
      isDeleted: false,
    });
    if (!ad) return next(new appError("Advertisement not found", 404));

    const { title, subtitle, badge, btntext, status, link } = req.body;
    const clearLink = link === ""; // empty string removes the link

    const validated = advertiseUpdateValidation.parse({
      title,
      subtitle,
      badge,
      btntext,
      status: status || undefined,
      image: req.file?.path,
      link: clearLink ? undefined : link,
    });

    // drop undefined fields so they don't overwrite existing values
    const update: Record<string, any> = Object.fromEntries(
      Object.entries(validated).filter(([, v]) => v !== undefined),
    );
    if (clearLink) update.$unset = { link: 1 };

    if (Object.keys(update).length === 0) {
      return res.json({
        success: true,
        statusCode: 200,
        message: "No changes to update",
        data: ad,
      });
    }

    const updated = await Advertise.findByIdAndUpdate(req.params.id, update, {
      new: true,
      runValidators: true,
    });

    res.json({
      success: true,
      statusCode: 200,
      message: "Advertisement updated successfully",
      data: updated,
    });
  } catch (error) {
    next(error);
  }
};

export const deleteAdvertiseById = async (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  try {
    const ad = await Advertise.findOneAndUpdate(
      { _id: req.params.id, isDeleted: false },
      { isDeleted: true },
      { new: true },
    );
    if (!ad) return next(new appError("Advertisement not found", 404));

    res.json({
      success: true,
      statusCode: 200,
      message: "Advertisement deleted successfully",
      data: ad,
    });
  } catch (error) {
    next(error);
  }
};
