export interface IFeedback {
  fullname: string;
  email: string;
  rating: number; // 1 - 5
  msg: string;
  createdAt?: Date | string;
  updatedAt?: Date | string;
}
