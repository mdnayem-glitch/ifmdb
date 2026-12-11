import { Types } from "mongoose";

export interface IInquiry {
  movie?: Types.ObjectId | null;
  name: string;
  email: string;
  phone: string;
  purpose: string;
  message: string;
  isDeleted?: boolean;
  createdAt?: string;
  updatedAt?: string;
}
