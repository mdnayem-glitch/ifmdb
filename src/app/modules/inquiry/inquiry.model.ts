import mongoose, { Schema } from "mongoose";
import { IInquiry } from "./inquiry.interface";

const InquirySchema: Schema = new Schema(
  {
    // Kis movie ke liye inquiry hai (populate karne par poori movie info milti hai)
    // NOTE: ref ka naam wahi hona chahiye jo Movie model mein mongoose.model('Movie', ...) diya hai
    movie: { type: Schema.Types.ObjectId, ref: "Movie", default: null },
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, trim: true },
    phone: { type: String, required: true, trim: true },
    purpose: { type: String, required: true, trim: true },
    message: { type: String, required: true, trim: true },
    isDeleted: { type: Boolean, default: false },
  },
  {
    timestamps: true,
    toJSON: {
      transform: function (doc, ret: any) {
        if (ret.createdAt)
          ret.createdAt = new Date(ret.createdAt).toLocaleString("en-IN", {
            timeZone: "Asia/Kolkata",
          });
        if (ret.updatedAt)
          ret.updatedAt = new Date(ret.updatedAt).toLocaleString("en-IN", {
            timeZone: "Asia/Kolkata",
          });
        return ret;
      },
    },
  },
);

InquirySchema.index({ movie: 1, isDeleted: 1, createdAt: -1 });

export const Inquiry = mongoose.model<IInquiry>("Inquiry", InquirySchema);
