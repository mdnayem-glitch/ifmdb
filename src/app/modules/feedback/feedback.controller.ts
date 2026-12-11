import { Request, Response, NextFunction } from "express";
import { Feedback } from "./feedback.model";
import { feedbackValidation } from "./feedback.validation";

// PUBLIC: submit feedback from the form
export const createFeedback = async (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  try {
    const validated = feedbackValidation.parse(req.body);
    const feedback = await Feedback.create(validated);

    res.status(201).json({
      success: true,
      statusCode: 201,
      message: "Thank you! Your feedback has been submitted",
      data: feedback,
    });
  } catch (error) {
    next(error);
  }
};

// ADMIN: list feedback (paginated, optional rating filter)
export const getAllFeedback = async (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  try {
    const page = Math.max(Number(req.query.page) || 1, 1);
    const limit = Math.min(Math.max(Number(req.query.limit) || 10, 1), 100);
    const filter: Record<string, any> = {};
    if (req.query.rating) filter.rating = Number(req.query.rating);

    const [data, total] = await Promise.all([
      Feedback.find(filter)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit),
      Feedback.countDocuments(filter),
    ]);

    res.json({
      success: true,
      statusCode: 200,
      message: "Feedback retrieved successfully",
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
      data,
    });
  } catch (error) {
    next(error);
  }
};

// ADMIN: delete one
export const deleteFeedback = async (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  try {
    const feedback = await Feedback.findByIdAndDelete(req.params.id);
    if (!feedback) {
      return res.status(404).json({
        success: false,
        statusCode: 404,
        message: "Feedback not found",
      });
    }
    res.json({
      success: true,
      statusCode: 200,
      message: "Feedback deleted successfully",
      data: feedback,
    });
  } catch (error) {
    next(error);
  }
};
