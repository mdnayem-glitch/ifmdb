import { Document } from "mongoose";

export type PopularLanguageStatus = "active" | "inactive";

export interface IPopularLanguage extends Document {
  title: string;
  img: string;
  status: PopularLanguageStatus;
  updatedAt: Date;
  createdAt: Date;
}
