import { NextFunction, Request, Response } from 'express';
import mongoose from 'mongoose';
import { Inquiry } from './inquiry.model';
import { inquiryCreateValidation, inquiryUpdateValidation } from './inquiry.validation';
import { appError } from '../../errors/appError';
import { userInterface } from '../../middlewares/userInterface';
import Movie from '../movies/movies.model';

export const createInquiry = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { name, email, phone, purpose, message, movieId, movieTitle, vendorId } = req.body;

    const validated = inquiryCreateValidation.parse({
      name,
      email,
      phone,
      purpose,
      message,
      movieId: typeof movieId === 'string' && movieId.trim() ? movieId.trim() : undefined,
      movieTitle: typeof movieTitle === 'string' && movieTitle.trim() ? movieTitle.trim() : undefined,
      vendorId: typeof vendorId === 'string' && vendorId.trim() ? vendorId.trim() : undefined,
    });

    let resolvedMovieId: mongoose.Types.ObjectId | null = null;
    let resolvedMovieTitle = validated.movieTitle || '';
    let resolvedVendorId: mongoose.Types.ObjectId | null = null;

    if (validated.movieId && mongoose.Types.ObjectId.isValid(validated.movieId)) {
      resolvedMovieId = new mongoose.Types.ObjectId(validated.movieId);
      const movie = await Movie.findById(resolvedMovieId).select('title vendorId');
      if (movie) {
        resolvedMovieTitle = movie.title || resolvedMovieTitle;
        if ((movie as any).vendorId) {
          resolvedVendorId = new mongoose.Types.ObjectId(String((movie as any).vendorId));
        }
      }
    }

    if (!resolvedVendorId && validated.vendorId && mongoose.Types.ObjectId.isValid(validated.vendorId)) {
      resolvedVendorId = new mongoose.Types.ObjectId(validated.vendorId);
    }

    const item = new Inquiry({
      name: validated.name,
      email: validated.email,
      phone: validated.phone,
      purpose: validated.purpose,
      message: validated.message,
      movieId: resolvedMovieId,
      movieTitle: resolvedMovieTitle,
      vendorId: resolvedVendorId,
    });
    await item.save();

    res.status(201).json({
      success: true,
      statusCode: 201,
      message: 'Inquiry submitted successfully',
      data: item,
    });
  } catch (error) {
    next(error);
  }
};

export const getAllInquiries = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = (req as userInterface).user;
    const { purpose, movieId } = req.query as { purpose?: string; movieId?: string };
    const filter: any = { isDeleted: false };

    if (purpose) filter.purpose = purpose;
    if (movieId && mongoose.Types.ObjectId.isValid(movieId)) {
      filter.movieId = new mongoose.Types.ObjectId(movieId);
    }

    // Vendors only see enquiries for their own Film Trade movies or directly addressed to them
    if (user && user.role === 'vendor') {
      const vendorMovieIds = await Movie.find({ vendorId: user._id }).distinct('_id');
      const scopeConditions: any[] = [{ vendorId: user._id }];
      if (vendorMovieIds.length > 0) {
        scopeConditions.push({ movieId: { $in: vendorMovieIds } });
      }
      filter.$or = scopeConditions;
    }

    const items = await Inquiry.find(filter)
      .populate('movieId', 'title posterUrl')
      .sort({ createdAt: -1 });

    res.json({
      success: true,
      statusCode: 200,
      message: items.length ? 'Inquiries retrieved successfully' : 'No inquiries found',
      data: items,
    });
  } catch (error) {
    next(error);
  }
};

export const getInquiryById = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const user = (req as userInterface).user;
    const item = await Inquiry.findOne({ _id: req.params.id, isDeleted: false })
      .populate('movieId', 'title posterUrl vendorId');
    if (!item) return next(new appError('Inquiry not found', 404));

    if (user && user.role === 'vendor') {
      const directVendorId = item.vendorId ? String(item.vendorId) : '';
      const populatedMovieVendorId =
        item.movieId && typeof item.movieId === 'object' && (item.movieId as any).vendorId
          ? String((item.movieId as any).vendorId)
          : '';
      const userId = String(user._id);
      if (directVendorId !== userId && populatedMovieVendorId !== userId) {
        return next(new appError('You do not have permission to perform this action', 403));
      }
    }

    res.json({
      success: true,
      statusCode: 200,
      message: 'Inquiry retrieved successfully',
      data: item,
    });
  } catch (error) {
    next(error);
  }
};

export const updateInquiryById = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { id } = req.params;
    const existing = await Inquiry.findOne({ _id: id, isDeleted: false });
    if (!existing) return next(new appError('Inquiry not found', 404));

    const { name, email, phone, purpose, message, movieId, movieTitle } = req.body;
    const updateData: any = {};
    if (name !== undefined) updateData.name = name;
    if (email !== undefined) updateData.email = email;
    if (phone !== undefined) updateData.phone = phone;
    if (purpose !== undefined) updateData.purpose = purpose;
    if (message !== undefined) updateData.message = message;
    if (movieId !== undefined) updateData.movieId = movieId;
    if (movieTitle !== undefined) updateData.movieTitle = movieTitle;

    const validated = inquiryUpdateValidation.parse(updateData);

    const updated = await Inquiry.findByIdAndUpdate(id, validated, { new: true });

    res.json({
      success: true,
      statusCode: 200,
      message: 'Inquiry updated successfully',
      data: updated,
    });
  } catch (error) {
    next(error);
  }
};

export const deleteInquiryById = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const updated = await Inquiry.findOneAndUpdate(
      { _id: req.params.id, isDeleted: false },
      { isDeleted: true },
      { new: true }
    );

    if (!updated) return next(new appError('Inquiry not found', 404));

    res.json({
      success: true,
      statusCode: 200,
      message: 'Inquiry deleted successfully',
      data: updated,
    });
  } catch (error) {
    next(error);
  }
};
