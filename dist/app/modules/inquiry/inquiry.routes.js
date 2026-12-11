"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.inquiryRouter = void 0;
const express_1 = require("express");
const inquiry_controller_1 = require("./inquiry.controller");
const router = (0, express_1.Router)();
router.get("/", inquiry_controller_1.getInquiries);
router.post("/", inquiry_controller_1.createInquiry);
router.post("/bulk-delete", inquiry_controller_1.bulkDeleteInquiries); // /:id se pehle
router.delete("/:id", inquiry_controller_1.deleteInquiry);
exports.inquiryRouter = router;
