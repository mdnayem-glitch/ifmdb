import mongoose, { Schema } from "mongoose";
import { IPopularGeners } from "./popularGeners.interface";

const formatIST = (d: Date | string) =>
  new Date(d).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" });

const PopularGenersSchema: Schema = new Schema(
  {
    title: { type: String, required: true, trim: true },
    img: { type: String, required: true, trim: true },
    status: {
      type: String,
      enum: ["active", "inactive"],
      default: "active",
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform: function (doc, ret: any) {
        if (ret.createdAt) ret.createdAt = formatIST(ret.createdAt);
        if (ret.updatedAt) ret.updatedAt = formatIST(ret.updatedAt);
        return ret;
      },
    },
  },
);

PopularGenersSchema.index({ status: 1, createdAt: 1 });

export const PopularGeners = mongoose.model<IPopularGeners>(
  "PopularGeners",
  PopularGenersSchema,
);
