import { NextFunction, Request, Response } from "express";
import { Banner } from "./banner.model";
import { bannerValidation, bannerUpdateValidation } from "./banner.validation";
import { appError } from "../../errors/appError";
import { cloudinary } from "../../config/cloudinary";
import { formatISTTimestamps, formatISTTimestampsList } from "../../utils/lean";

type UploadedFiles = { [field: string]: Express.Multer.File[] };

const getFiles = (req: Request) => {
  const files = (req.files || {}) as UploadedFiles;
  return {
    movieNameImg: files.movieNameImg?.[0]?.path,
    MovieBanner: files.MovieBanner?.[0]?.path,
  };
};

// Gets the Cloudinary public_id (including folder) from the image URL
const deleteImage = async (url?: string) => {
  const publicId = url?.match(/\/upload\/(?:v\d+\/)?(.+)\.[^./]+$/)?.[1];
  if (!publicId) return;
  try {
    await cloudinary.uploader.destroy(publicId);
  } catch (err) {
    console.error("Cloudinary delete failed:", err);
  }
};

const deleteUploads = async (req: Request) => {
  await Promise.all(Object.values(getFiles(req)).map(deleteImage));
};

const getBody = (req: Request) => {
  const b = req.body;
  const data: Record<string, unknown> = {};
  const keys = [
    "movieName",
    "duration",
    "releaseYr",
    "Language",
    "certidied",
    "shortDesc",
    "tags",
    "bannerType",
    "platform",
  ];
  keys.forEach((key) => {
    if (b[key] !== undefined) data[key] = b[key];
  });
  if (b.isActive !== undefined)
    data.isActive = b.isActive === "true" || b.isActive === true;
  if (b.order !== undefined && b.order !== "") data.order = Number(b.order);
  return data;
};

export const createBanner = async (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  try {
    const images = getFiles(req);
    if (!images.movieNameImg || !images.MovieBanner) {
      await deleteUploads(req);
      next(
        new appError(
          "Movie name image and movie banner are both required",
          400,
        ),
      );
      return;
    }

    const validated = bannerValidation.parse({ ...getBody(req), ...images });
    const banner = await Banner.create(validated);

    res
      .status(201)
      .json({
        success: true,
        statusCode: 201,
        message: "Banner created successfully",
        data: banner,
      });
  } catch (error) {
    await deleteUploads(req);
    next(error);
  }
};

export const getAllBanners = async (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  try {
    const { active, bannerType, platform } = req.query;
    const filter: any = { isDeleted: false };

    if (active === "true") filter.isActive = true;
    if (bannerType) filter.bannerType = bannerType;
    if (platform && platform !== "all")
      filter.platform = { $in: [platform, "both"] };

    const banners = formatISTTimestampsList(
      await Banner.find(filter)
        .sort({ order: 1, createdAt: -1 })
        .lean({ defaults: true }),
    );

    res.json({
      success: true,
      statusCode: 200,
      message: banners.length
        ? "Banners retrieved successfully"
        : "No banners found",
      data: banners,
    });
  } catch (error) {
    next(error);
  }
};

export const getBannerById = async (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  try {
    const banner = formatISTTimestamps(
      await Banner.findOne({
        _id: req.params.id,
        isDeleted: false,
      }).lean({ defaults: true }),
    );
    if (!banner) {
      next(new appError("Banner not found", 404));
      return;
    }
    res.json({
      success: true,
      statusCode: 200,
      message: "Banner retrieved successfully",
      data: banner,
    });
  } catch (error) {
    next(error);
  }
};

export const updateBannerById = async (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  try {
    const banner = await Banner.findOne({
      _id: req.params.id,
      isDeleted: false,
    })
      .select("_id movieNameImg MovieBanner")
      .lean();
    if (!banner) {
      await deleteUploads(req);
      next(new appError("Banner not found", 404));
      return;
    }

    const images = getFiles(req);
    const data: Record<string, unknown> = getBody(req);
    if (images.movieNameImg) data.movieNameImg = images.movieNameImg;
    if (images.MovieBanner) data.MovieBanner = images.MovieBanner;

    const validated = bannerUpdateValidation.parse(data);
    const oldNameImg = banner.movieNameImg;
    const oldBanner = banner.MovieBanner;

    const updated = await Banner.findByIdAndUpdate(banner._id, validated, {
      new: true,
      runValidators: true,
    });

    // Delete old images only after the update succeeds
    if (images.movieNameImg) await deleteImage(oldNameImg);
    if (images.MovieBanner) await deleteImage(oldBanner);

    res.json({
      success: true,
      statusCode: 200,
      message: "Banner updated successfully",
      data: updated,
    });
  } catch (error) {
    await deleteUploads(req);
    next(error);
  }
};

export const deleteBannerById = async (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  try {
    const banner = await Banner.findOneAndUpdate(
      { _id: req.params.id, isDeleted: false },
      { isDeleted: true },
      { new: true },
    );
    if (!banner) {
      next(new appError("Banner not found", 404));
      return;
    }
    res.json({
      success: true,
      statusCode: 200,
      message: "Banner deleted successfully",
      data: banner,
    });
  } catch (error) {
    next(error);
  }
};
