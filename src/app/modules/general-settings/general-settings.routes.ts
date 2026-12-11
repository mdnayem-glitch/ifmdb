import express from "express";
import { auth } from "../../middlewares/authMiddleware";
import {
  getGeneralSettings,
  updateGeneralSettings,
} from "./general-settings.controller";
import { upload } from "../../config/cloudinary";

const router = express.Router();

/**
 * @swagger
 * tags:
 *   - name: General Settings
 *     description: Manage site-wide general settings
 */

/**
 * @swagger
 * /v1/api/general-settings:
 *   get:
 *     summary: Get general settings
 *     tags: [General Settings]
 *     responses:
 *       200:
 *         description: General settings retrieved successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                 statusCode:
 *                   type: integer
 *                 message:
 *                   type: string
 *                 data:
 *                   $ref: '#/components/schemas/GeneralSettings'
 */
router.get("/", getGeneralSettings);

/**
 * @swagger
 * /v1/api/general-settings:
 *   put:
 *     summary: Update general settings
 *     description: Admin only. Send any of the fields to update. Images are uploaded as files.
 *     tags: [General Settings]
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: false
 *       content:
 *         multipart/form-data:
 *           schema:
 *             type: object
 *             properties:
 *               number: { type: string }
 *               email: { type: string }
 *               facebook: { type: string }
 *               instagram: { type: string }
 *               linkedin: { type: string }
 *               twitter: { type: string }
 *               youtube: { type: string }
 *               address: { type: string }
 *               footercopyright: { type: string }
 *               googlePlayUrl: { type: string }
 *               applePlayUrl: { type: string }
 *               logo: { type: string, format: binary }
 *               favicon: { type: string, format: binary }
 *               googlePlayImg: { type: string, format: binary }
 *               applePlayImg: { type: string, format: binary }
 *     responses:
 *       200:
 *         description: General settings updated successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                 statusCode:
 *                   type: integer
 *                 message:
 *                   type: string
 *                 data:
 *                   $ref: '#/components/schemas/GeneralSettings'
 */
router.put(
  "/",
  auth("admin"),
  upload.fields([
    { name: "logo", maxCount: 1 },
    { name: "favicon", maxCount: 1 },
    { name: "googlePlayImg", maxCount: 1 },
    { name: "applePlayImg", maxCount: 1 },
  ]),
  updateGeneralSettings,
);

export const generalSettingsRouter = router;
