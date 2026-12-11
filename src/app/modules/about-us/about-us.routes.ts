import express from "express";
import { auth } from "../../middlewares/authMiddleware";
import { getAboutUs, updateAboutUs } from "./about-us.controller";

const router = express.Router();

router.get("/", getAboutUs);
router.put("/", auth("admin"), updateAboutUs);

export const AboutUsRouter = router;
