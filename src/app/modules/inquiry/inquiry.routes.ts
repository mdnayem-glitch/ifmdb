import { Router } from "express";
import {
  getInquiries,
  createInquiry,
  deleteInquiry,
  bulkDeleteInquiries,
} from "./inquiry.controller";

const router = Router();

router.get("/", getInquiries);
router.post("/", createInquiry);
router.post("/bulk-delete", bulkDeleteInquiries); // /:id se pehle
router.delete("/:id", deleteInquiry);

export const inquiryRouter = router;
