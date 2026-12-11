import { Request, Response } from "express";
import mongoose from "mongoose";
import { Inquiry } from "./inquiry.model";

// POST /inquiries
export const createInquiry = async (req: Request, res: Response) => {
  try {
    const { movie, name, email, phone, purpose, message } = req.body;

    if (
      !name?.trim() ||
      !email?.trim() ||
      !phone?.trim() ||
      !purpose?.trim() ||
      !message?.trim()
    ) {
      return res.status(400).json({
        success: false,
        statusCode: 400,
        message: "name, email, phone, purpose and message are required",
      });
    }

    // movie optional hai (general inquiry), lekin dena ho to valid ObjectId hona chahiye
    if (movie && !mongoose.isValidObjectId(movie)) {
      return res
        .status(400)
        .json({ success: false, statusCode: 400, message: "Invalid movie id" });
    }

    const inquiry = await Inquiry.create({
      movie: movie || null,
      name,
      email,
      phone,
      purpose,
      message,
    });

    const populated = await inquiry.populate("movie", "name img");

    return res.status(201).json({
      success: true,
      statusCode: 201,
      message: "Inquiry submitted successfully",
      data: populated,
    });
  } catch (error: any) {
    return res
      .status(500)
      .json({ success: false, statusCode: 500, message: error.message });
  }
};

// GET /inquiries
export const getInquiries = async (req: Request, res: Response) => {
  try {
    const inquiries = await Inquiry.find({ isDeleted: false })
      .populate("movie", "name img") // Movie schema ke actual field names
      .sort({ createdAt: -1 });

    return res.status(200).json({
      success: true,
      statusCode: 200,
      message: "Inquiries fetched successfully",
      data: inquiries,
    });
  } catch (error: any) {
    return res
      .status(500)
      .json({ success: false, statusCode: 500, message: error.message });
  }
};

// DELETE /inquiries/:id  (soft delete)
export const deleteInquiry = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;

    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({
        success: false,
        statusCode: 400,
        message: "Invalid inquiry id",
      });
    }

    const inquiry = await Inquiry.findOneAndUpdate(
      { _id: id, isDeleted: false },
      { $set: { isDeleted: true } },
      { new: true },
    );

    if (!inquiry) {
      return res.status(404).json({
        success: false,
        statusCode: 404,
        message: "Inquiry not found",
      });
    }

    return res.status(200).json({
      success: true,
      statusCode: 200,
      message: "Inquiry deleted successfully",
      data: inquiry,
    });
  } catch (error: any) {
    return res
      .status(500)
      .json({ success: false, statusCode: 500, message: error.message });
  }
};

// POST /inquiries/bulk-delete  (soft delete)
export const bulkDeleteInquiries = async (req: Request, res: Response) => {
  try {
    const { ids } = req.body;

    if (!Array.isArray(ids) || ids.length === 0) {
      return res.status(400).json({
        success: false,
        statusCode: 400,
        message: "ids array is required",
      });
    }

    const validIds = ids.filter((id: string) => mongoose.isValidObjectId(id));

    if (validIds.length === 0) {
      return res.status(400).json({
        success: false,
        statusCode: 400,
        message: "No valid ids provided",
      });
    }

    const result = await Inquiry.updateMany(
      { _id: { $in: validIds }, isDeleted: false },
      { $set: { isDeleted: true } },
    );

    return res.status(200).json({
      success: true,
      statusCode: 200,
      message: "Inquiries deleted successfully",
      data: { deletedCount: result.modifiedCount },
    });
  } catch (error: any) {
    return res
      .status(500)
      .json({ success: false, statusCode: 500, message: error.message });
  }
};
