import mongoose, { Schema } from "mongoose";

const ReactionSchema = new Schema(
  {
    visitorId: { type: String, required: true, maxlength: 64 }, // browser ki ID, login zaroori nahi
    movieId: {
      type: Schema.Types.ObjectId,
      ref: "Movie",
      required: true,
      index: true,
    },
    type: { type: String, enum: ["like", "dislike"], required: true },
  },
  { timestamps: true },
);

// Ek browser se ek movie par ek hi reaction
ReactionSchema.index({ visitorId: 1, movieId: 1 }, { unique: true });

export const Reaction = mongoose.model("MovieReaction", ReactionSchema);
