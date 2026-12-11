import express from "express";
import { ReactionController } from "./reaction.controller";

const router = express.Router();

// Public routes: login ki zaroorat nahi
router.get("/:movieId", ReactionController.getReaction);
router.put("/:movieId", ReactionController.setReaction);

export const reactionRouter = router;
