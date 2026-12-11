import { z } from "zod";

export const feedbackValidation = z.object({
  fullname: z.string().trim().min(1, "Name is required"),
  email: z.string().trim().email("Invalid email address"),
  rating: z.coerce
    .number()
    .int()
    .min(1, "Please select a rating")
    .max(5, "Rating cannot exceed 5"),
  msg: z.string().trim().min(1, "Message is required"),
});
