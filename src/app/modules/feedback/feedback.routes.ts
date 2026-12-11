import express from "express";
import { auth } from "../../middlewares/authMiddleware";
import {
  createFeedback,
  getAllFeedback,
  deleteFeedback,
} from "./feedback.controller";

const router = express.Router();

/**
 * @swagger
 * tags:
 *   - name: Feedback
 *     description: Customer feedback with star rating
 */

/**
 * @swagger
 * /v1/api/feedback:
 *   post:
 *     summary: Submit feedback
 *     tags: [Feedback]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               fullname: { type: string }
 *               email: { type: string }
 *               rating: { type: integer, minimum: 1, maximum: 5 }
 *               msg: { type: string }
 *             required: [fullname, email, rating, msg]
 *     responses:
 *       201:
 *         description: Feedback submitted successfully
 */
router.post("/", createFeedback);

/**
 * @swagger
 * /v1/api/feedback:
 *   get:
 *     summary: Get all feedback (admin)
 *     tags: [Feedback]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: page
 *         schema: { type: integer }
 *       - in: query
 *         name: limit
 *         schema: { type: integer }
 *       - in: query
 *         name: rating
 *         schema: { type: integer, minimum: 1, maximum: 5 }
 *     responses:
 *       200:
 *         description: Feedback retrieved successfully
 */
router.get("/", auth("admin"), getAllFeedback);

/**
 * @swagger
 * /v1/api/feedback/{id}:
 *   delete:
 *     summary: Delete feedback (admin)
 *     tags: [Feedback]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string }
 *     responses:
 *       200:
 *         description: Feedback deleted successfully
 *       404:
 *         description: Feedback not found
 */
router.delete("/:id", auth("admin"), deleteFeedback);

export const feedbackRouter = router;
