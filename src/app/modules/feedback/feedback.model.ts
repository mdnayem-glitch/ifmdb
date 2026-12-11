import mongoose, { Schema } from "mongoose";
import { IFeedback } from "./feedback.interface";

const formatIST = (d: Date | string) =>
  new Date(d).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" });

const FeedbackSchema: Schema = new Schema(
  {
    fullname: { type: String, required: true, trim: true },
    email: { type: String, required: true, trim: true, lowercase: true },
    rating: { type: Number, required: true, min: 1, max: 5 },
    msg: { type: String, required: true, trim: true },
  },
  {
    timestamps: true,
    toJSON: {
      transform: function (doc, ret: any) {
        if (ret.createdAt) ret.createdAt = formatIST(ret.createdAt);
        if (ret.updatedAt) ret.updatedAt = formatIST(ret.updatedAt);
        return ret; // the original transform forgot to return ret
      },
    },
  },
);

export const Feedback = mongoose.model<IFeedback>("Feedback", FeedbackSchema);
