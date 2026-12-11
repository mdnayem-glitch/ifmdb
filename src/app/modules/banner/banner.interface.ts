import { Document } from "mongoose";

export type BannerType = "home" | "film_mart" | "events" | "watch_movies";
export type BannerPlatform = "web" | "mobile" | "both";

export interface IBanner extends Document {
  movieNameImg: string;
  movieName: string;
  MovieBanner: string;
  duration: string;
  releaseYr: string;
  Language: string;
  certidied: string;
  shortDesc: string;
  tags: string;
  bannerType: BannerType;
  platform: BannerPlatform;
  isActive: boolean;
  order: number;
  isDeleted: boolean;
  createdAt: Date;
  updatedAt: Date;
}
