import { Request, Response, NextFunction } from "express";
import { GeneralSettings } from "./general-settings.model";
import { generalSettingsValidation } from "./general-settings.validation";
import { formatISTTimestamps } from "../../utils/lean";

// Upload field names that map 1:1 to model fields
const FILE_FIELDS = [
  "logo",
  "favicon",
  "googlePlayImg",
  "applePlayImg",
] as const;
type FileField = (typeof FILE_FIELDS)[number];
type MulterFiles = Partial<Record<FileField, Express.Multer.File[]>>;

export const getGeneralSettings = async (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  try {
    let settings: any = formatISTTimestamps(
      await GeneralSettings.findOne().lean({ defaults: true }),
    );
    if (!settings) {
      settings = await GeneralSettings.create({});
    }
    res.json({
      success: true,
      statusCode: 200,
      message: "General settings retrieved successfully",
      data: settings,
    });
  } catch (error) {
    next(error);
  }
};

export const updateGeneralSettings = async (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  try {
    const validated = generalSettingsValidation.parse(req.body || {});
    const update: Record<string, any> = { ...validated };

    // Uploaded images: take the Cloudinary URL from each file field
    const files = (req.files || {}) as MulterFiles;
    for (const field of FILE_FIELDS) {
      const file = files[field]?.[0];
      if (file) update[field] = (file as any).path;
    }

    let settings = await GeneralSettings.findOne();
    if (!settings) {
      settings = await GeneralSettings.create(update);
    } else {
      Object.assign(settings, update);
      await settings.save();
    }

    res.json({
      success: true,
      statusCode: 200,
      message: "General settings updated successfully",
      data: settings,
    });
  } catch (error) {
    next(error);
  }
};
