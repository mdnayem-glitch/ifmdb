"use strict";
var __awaiter = (this && this.__awaiter) || function (thisArg, _arguments, P, generator) {
    function adopt(value) { return value instanceof P ? value : new P(function (resolve) { resolve(value); }); }
    return new (P || (P = Promise))(function (resolve, reject) {
        function fulfilled(value) { try { step(generator.next(value)); } catch (e) { reject(e); } }
        function rejected(value) { try { step(generator["throw"](value)); } catch (e) { reject(e); } }
        function step(result) { result.done ? resolve(result.value) : adopt(result.value).then(fulfilled, rejected); }
        step((generator = generator.apply(thisArg, _arguments || [])).next());
    });
};
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.bulkDeleteInquiries = exports.deleteInquiry = exports.getInquiries = exports.createInquiry = void 0;
const mongoose_1 = __importDefault(require("mongoose"));
const inquiry_model_1 = require("./inquiry.model");
// POST /inquiries
const createInquiry = (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    try {
        const { movie, name, email, phone, purpose, message } = req.body;
        if (!(name === null || name === void 0 ? void 0 : name.trim()) ||
            !(email === null || email === void 0 ? void 0 : email.trim()) ||
            !(phone === null || phone === void 0 ? void 0 : phone.trim()) ||
            !(purpose === null || purpose === void 0 ? void 0 : purpose.trim()) ||
            !(message === null || message === void 0 ? void 0 : message.trim())) {
            return res.status(400).json({
                success: false,
                statusCode: 400,
                message: "name, email, phone, purpose and message are required",
            });
        }
        // movie optional hai (general inquiry), lekin dena ho to valid ObjectId hona chahiye
        if (movie && !mongoose_1.default.isValidObjectId(movie)) {
            return res
                .status(400)
                .json({ success: false, statusCode: 400, message: "Invalid movie id" });
        }
        const inquiry = yield inquiry_model_1.Inquiry.create({
            movie: movie || null,
            name,
            email,
            phone,
            purpose,
            message,
        });
        const populated = yield inquiry.populate("movie", "name img");
        return res.status(201).json({
            success: true,
            statusCode: 201,
            message: "Inquiry submitted successfully",
            data: populated,
        });
    }
    catch (error) {
        return res
            .status(500)
            .json({ success: false, statusCode: 500, message: error.message });
    }
});
exports.createInquiry = createInquiry;
// GET /inquiries
const getInquiries = (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    try {
        const inquiries = yield inquiry_model_1.Inquiry.find({ isDeleted: false })
            .populate("movie", "name img") // Movie schema ke actual field names
            .sort({ createdAt: -1 });
        return res.status(200).json({
            success: true,
            statusCode: 200,
            message: "Inquiries fetched successfully",
            data: inquiries,
        });
    }
    catch (error) {
        return res
            .status(500)
            .json({ success: false, statusCode: 500, message: error.message });
    }
});
exports.getInquiries = getInquiries;
// DELETE /inquiries/:id  (soft delete)
const deleteInquiry = (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    try {
        const { id } = req.params;
        if (!mongoose_1.default.isValidObjectId(id)) {
            return res.status(400).json({
                success: false,
                statusCode: 400,
                message: "Invalid inquiry id",
            });
        }
        const inquiry = yield inquiry_model_1.Inquiry.findOneAndUpdate({ _id: id, isDeleted: false }, { $set: { isDeleted: true } }, { new: true });
        if (!inquiry) {
            return res.status(404).json({
                success: false,
                statusCode: 404,
                message: "Inquiry not found",
            });
        }
        return res.status(200).json({
            success: true,
            statusCode: 200,
            message: "Inquiry deleted successfully",
            data: inquiry,
        });
    }
    catch (error) {
        return res
            .status(500)
            .json({ success: false, statusCode: 500, message: error.message });
    }
});
exports.deleteInquiry = deleteInquiry;
// POST /inquiries/bulk-delete  (soft delete)
const bulkDeleteInquiries = (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    try {
        const { ids } = req.body;
        if (!Array.isArray(ids) || ids.length === 0) {
            return res.status(400).json({
                success: false,
                statusCode: 400,
                message: "ids array is required",
            });
        }
        const validIds = ids.filter((id) => mongoose_1.default.isValidObjectId(id));
        if (validIds.length === 0) {
            return res.status(400).json({
                success: false,
                statusCode: 400,
                message: "No valid ids provided",
            });
        }
        const result = yield inquiry_model_1.Inquiry.updateMany({ _id: { $in: validIds }, isDeleted: false }, { $set: { isDeleted: true } });
        return res.status(200).json({
            success: true,
            statusCode: 200,
            message: "Inquiries deleted successfully",
            data: { deletedCount: result.modifiedCount },
        });
    }
    catch (error) {
        return res
            .status(500)
            .json({ success: false, statusCode: 500, message: error.message });
    }
});
exports.bulkDeleteInquiries = bulkDeleteInquiries;
