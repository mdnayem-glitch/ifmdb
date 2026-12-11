import mongoose, { Schema } from "mongoose";
import { IGeneralSettings } from "./general-settings.interface";

const formatIST = (d: Date | string) =>
  new Date(d).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" });

const GeneralSettingsSchema: Schema = new Schema(
  {
    number: { type: String, default: "" },
    email: { type: String, default: "" },
    facebook: { type: String, default: "" },
    instagram: { type: String, default: "" },
    linkedin: { type: String, default: "" },
    twitter: { type: String, default: "" },
    youtube: { type: String, default: "" },
    favicon: { type: String, default: "" },
    logo: { type: String, default: "" },
    address: { type: String, default: "" },
    footercopyright: { type: String, default: "" },
    googlePlayImg: { type: String, default: "" },
    googlePlayUrl: { type: String, default: "" },
    applePlayImg: { type: String, default: "" },
    applePlayUrl: { type: String, default: "" },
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

export const GeneralSettings = mongoose.model<IGeneralSettings>(
  "GeneralSettings",
  GeneralSettingsSchema,
);
