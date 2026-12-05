import mongoose from 'mongoose';

export interface IInquiry {
  name: string;
  email: string;
  phone: string;
  purpose: string;
  message: string;
  movieId?: mongoose.Types.ObjectId | string | null;
  movieTitle?: string;
  vendorId?: mongoose.Types.ObjectId | string | null;
  isDeleted?: boolean;
  createdAt?: string;
  updatedAt?: string;
}
