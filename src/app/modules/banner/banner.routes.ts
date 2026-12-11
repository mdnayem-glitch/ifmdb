import express from "express";
import {
  createBanner,
  getAllBanners,
  getBannerById,
  updateBannerById,
  deleteBannerById,
} from "./banner.controller";
import { upload } from "../../config/cloudinary";
import { auth } from "../../middlewares/authMiddleware";

const router = express.Router();

const bannerUpload = upload.fields([
  { name: "movieNameImg", maxCount: 1 },
  { name: "MovieBanner", maxCount: 1 },
]);

/**
 * @swagger
 * components:
 *   schemas:
 *     BannerForm:
 *       type: object
 *       properties:
 *         movieNameImg: { type: string, format: binary }
 *         movieName: { type: string }
 *         MovieBanner: { type: string, format: binary }
 *         duration: { type: string, example: "2h 15m" }
 *         releaseYr: { type: string, example: "2026" }
 *         Language: { type: string, example: Hindi }
 *         certidied: { type: string, example: "U/A" }
 *         shortDesc: { type: string }
 *         tags: { type: string, example: "Action, Drama" }
 *         bannerType: { type: string, enum: [home, film_mart, events, watch_movies] }
 *         platform: { type: string, enum: [web, mobile, both] }
 *         isActive: { type: boolean }
 *         order: { type: integer }
 */

/**
 * @swagger
 * /v1/api/banners:
 *   post:
 *     summary: Create a banner (admin)
 *     tags: [Banners]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         multipart/form-data:
 *           schema:
 *             $ref: '#/components/schemas/BannerForm'
 *     responses:
 *       201: { description: Created }
 *       400: { description: Validation error }
 *   get:
 *     summary: Get all banners
 *     tags: [Banners]
 *     parameters:
 *       - { in: query, name: active, schema: { type: boolean } }
 *       - { in: query, name: bannerType, schema: { type: string, enum: [home, film_mart, events, watch_movies] } }
 *       - { in: query, name: platform, schema: { type: string, enum: [web, mobile, both, all] } }
 *     responses:
 *       200: { description: Success }
 */
router.post("/", auth("admin"), bannerUpload, createBanner);
router.get("/", getAllBanners);

/**
 * @swagger
 * /v1/api/banners/{id}:
 *   get:
 *     summary: Get a banner by ID
 *     tags: [Banners]
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string } }
 *     responses:
 *       200: { description: Success }
 *       404: { description: Not found }
 *   put:
 *     summary: Update a banner (admin)
 *     tags: [Banners]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string } }
 *     requestBody:
 *       content:
 *         multipart/form-data:
 *           schema:
 *             $ref: '#/components/schemas/BannerForm'
 *     responses:
 *       200: { description: Updated }
 *       404: { description: Not found }
 *   delete:
 *     summary: Soft delete a banner (admin)
 *     tags: [Banners]
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - { in: path, name: id, required: true, schema: { type: string } }
 *     responses:
 *       200: { description: Deleted }
 *       404: { description: Not found }
 */
router.get("/:id", getBannerById);
router.put("/:id", auth("admin"), bannerUpload, updateBannerById);
router.delete("/:id", auth("admin"), deleteBannerById);

export const bannerRouter = router;
