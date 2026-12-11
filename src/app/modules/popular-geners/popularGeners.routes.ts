import express from "express";
import { auth } from "../../middlewares/authMiddleware";
import { upload } from "../../config/cloudinary";
import {
  createPopularGeners,
  deletePopularGeners,
  getPopularGenersById,
  getPopularGenerss,
  updatePopularGeners,
} from "./popularGeners.controller";

const router = express.Router();

/**
 * @swagger
 * tags:
 *   - name: Popular Geners
 *     description: Manage the Popular Geners cards
 */

/**
 * @swagger
 * /v1/api/popular-geners:
 *   get:
 *     summary: Get popular geners (active only unless all=true)
 *     tags: [Popular Geners]
 *     parameters:
 *       - in: query
 *         name: all
 *         required: false
 *         schema: { type: boolean }
 *         description: Pass true to include inactive cards (admin panel)
 *     responses:
 *       200:
 *         description: Popular geners retrieved successfully
 */
router.get("/", getPopularGenerss);

/**
 * @swagger
 * /v1/api/popular-geners/{id}:
 *   get:
 *     summary: Get one popular gener
 *     tags: [Popular Geners]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string }
 *     responses:
 *       200:
 *         description: Popular gener retrieved successfully
 *       404:
 *         description: Popular gener not found
 */
router.get("/:id", getPopularGenersById);

/**
 * @swagger
 * /v1/api/popular-geners:
 *   post:
 *     summary: Create a popular gener card (admin)
 *     tags: [Popular Geners]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         multipart/form-data:
 *           schema:
 *             type: object
 *             properties:
 *               title: { type: string }
 *               status: { type: string, enum: [active, inactive], default: active }
 *               img: { type: string, format: binary }
 *             required: [title, img]
 *     responses:
 *       201:
 *         description: Popular gener created successfully
 */
router.post("/", auth("admin"), upload.single("img"), createPopularGeners);

/**
 * @swagger
 * /v1/api/popular-geners/{id}:
 *   put:
 *     summary: Update title, status and/or image of a popular gener card (admin)
 *     tags: [Popular Geners]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string }
 *     requestBody:
 *       required: true
 *       content:
 *         multipart/form-data:
 *           schema:
 *             type: object
 *             properties:
 *               title: { type: string }
 *               status: { type: string, enum: [active, inactive] }
 *               img: { type: string, format: binary }
 *     responses:
 *       200:
 *         description: Popular gener updated successfully
 *       404:
 *         description: Popular gener not found
 */
router.put("/:id", auth("admin"), upload.single("img"), updatePopularGeners);

/**
 * @swagger
 * /v1/api/popular-geners/{id}:
 *   delete:
 *     summary: Delete a popular gener card (admin)
 *     tags: [Popular Geners]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string }
 *     responses:
 *       200:
 *         description: Popular gener deleted successfully
 *       404:
 *         description: Popular gener not found
 */
router.delete("/:id", auth("admin"), deletePopularGeners);

export const popularGenersRouter = router;
