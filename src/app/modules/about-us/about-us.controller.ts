import { NextFunction, Request, Response } from "express";
import { AboutUs } from "./about-us.model";
import { AboutUsValidation } from "./about-us.validation";

// There is only one About Us document; create it with defaults if missing.
const findOrCreate = async () =>
  (await AboutUs.findOne()) ?? (await AboutUs.create({}));

export const getAboutUs = async (
  _req: Request,
  res: Response,
  next: NextFunction,
) => {
  try {
    const aboutUs = await findOrCreate();

    res.json({
      success: true,
      statusCode: 200,
      message: "About Us retrieved successfully",
      data: aboutUs,
    });
  } catch (error) {
    next(error);
  }
};

export const updateAboutUs = async (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  try {
    const data = AboutUsValidation.parse(req.body);
    const aboutUs = await findOrCreate();

    aboutUs.set(data);
    await aboutUs.save();

    res.json({
      success: true,
      statusCode: 200,
      message: "About Us updated successfully",
      data: aboutUs,
    });
  } catch (error) {
    next(error);
  }
};
