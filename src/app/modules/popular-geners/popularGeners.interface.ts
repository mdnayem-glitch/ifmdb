import { Document } from "mongoose";

export type PopularGenersStatus = "active" | "inactive";

export interface IPopularGeners extends Document {
  title: string;
  img: string;
  status: PopularGenersStatus;
  updatedAt: Date;
  createdAt: Date;
}
