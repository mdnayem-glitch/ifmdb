import express from "express";
import { auth } from "../../middlewares/authMiddleware";
import { upload } from "../../config/cloudinary";
import {
  createPopularLanguage,
  deletePopularLanguage,
  getPopularLanguageById,
  getPopularLanguages,
  updatePopularLanguage,
} from "./popularLanguage.controller";

const router = express.Router();

/**
 * @swagger
 * tags:
 *   - name: Popular Languages
 *     description: Manage the Popular Languages cards
 */

/**
 * @swagger
 * /v1/api/popular-language:
 *   get:
 *     summary: Get popular languages (active only unless all=true)
 *     tags: [Popular Languages]
 *     parameters:
 *       - in: query
 *         name: all
 *         required: false
 *         schema: { type: boolean }
 *         description: Pass true to include inactive cards (admin panel)
 *     responses:
 *       200:
 *         description: Popular languages retrieved successfully
 */
router.get("/", getPopularLanguages);

/**
 * @swagger
 * /v1/api/popular-language/{id}:
 *   get:
 *     summary: Get one popular language
 *     tags: [Popular Languages]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string }
 *     responses:
 *       200:
 *         description: Popular language retrieved successfully
 *       404:
 *         description: Popular language not found
 */
router.get("/:id", getPopularLanguageById);

/**
 * @swagger
 * /v1/api/popular-language:
 *   post:
 *     summary: Create a popular language card (admin)
 *     tags: [Popular Languages]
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
 *         description: Popular language created successfully
 */
router.post("/", auth("admin"), upload.single("img"), createPopularLanguage);

/**
 * @swagger
 * /v1/api/popular-language/{id}:
 *   put:
 *     summary: Update title, status and/or image of a popular language card (admin)
 *     tags: [Popular Languages]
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
 *         description: Popular language updated successfully
 *       404:
 *         description: Popular language not found
 */
router.put("/:id", auth("admin"), upload.single("img"), updatePopularLanguage);

/**
 * @swagger
 * /v1/api/popular-language/{id}:
 *   delete:
 *     summary: Delete a popular language card (admin)
 *     tags: [Popular Languages]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string }
 *     responses:
 *       200:
 *         description: Popular language deleted successfully
 *       404:
 *         description: Popular language not found
 */
router.delete("/:id", auth("admin"), deletePopularLanguage);

export const popularLanguageRouter = router;
