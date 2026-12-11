import mongoose, { Schema } from "mongoose";
import { IBanner } from "./banner.interface";

const requiredString = { type: String, required: true, trim: true };

const BannerSchema = new Schema<IBanner>(
  {
    movieNameImg: requiredString,
    movieName: requiredString,
    MovieBanner: requiredString,
    duration: requiredString,
    releaseYr: requiredString,
    Language: requiredString,
    certidied: requiredString,
    shortDesc: requiredString,
    tags: requiredString,
    bannerType: {
      type: String,
      enum: ["home", "film_mart", "events", "watch_movies"],
      required: true,
      default: "home",
    },
    platform: {
      type: String,
      enum: ["web", "mobile", "both"],
      required: true,
      default: "both",
    },
    isActive: { type: Boolean, default: true },
    order: { type: Number, default: 0 },
    isDeleted: { type: Boolean, default: false },
  },
  {
    timestamps: true,
    toJSON: {
      transform: function (_doc, ret: any) {
        ret.createdAt = new Date(ret.createdAt).toLocaleString("en-IN", {
          timeZone: "Asia/Kolkata",
        });
        ret.updatedAt = new Date(ret.updatedAt).toLocaleString("en-IN", {
          timeZone: "Asia/Kolkata",
        });
        return ret;
      },
    },
  },
);

export const Banner = mongoose.model<IBanner>("Banner", BannerSchema);
