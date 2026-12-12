import mongoose, { Schema } from "mongoose";
import { IAdvertise } from "./advertise.interface";

const formatIST = (d: Date | string) =>
  new Date(d).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" });

const AdvertiseSchema: Schema = new Schema(
  {
    title: { type: String, required: true, trim: true },
    subtitle: { type: String, required: true, trim: true },
    badge: { type: String, required: true, trim: true },
    image: { type: String, required: true, trim: true },
    btntext: { type: String, required: true, trim: true },
    link: { type: String, trim: true },
    status: { type: String, enum: ["active", "inactive"], default: "active" },
    isDeleted: { type: Boolean, default: false },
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

AdvertiseSchema.index({ isDeleted: 1, createdAt: -1 });

export const Advertise = mongoose.model<IAdvertise>(
  "Advertise",
  AdvertiseSchema,
);
