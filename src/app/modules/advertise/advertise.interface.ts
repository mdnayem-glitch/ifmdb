export type AdvertiseStatus = "active" | "inactive";

export interface IAdvertise {
  title: string;
  subtitle: string;
  badge: string;
  image: string;
  btntext: string;
  status: AdvertiseStatus;
  link?: string;
  isDeleted?: boolean;
  createdAt?: Date | string;
  updatedAt?: Date | string;
}
