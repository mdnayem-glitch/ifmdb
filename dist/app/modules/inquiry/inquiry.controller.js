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
exports.deleteInquiryById = exports.updateInquiryById = exports.getInquiryById = exports.getAllInquiries = exports.createInquiry = void 0;
const mongoose_1 = __importDefault(require("mongoose"));
const inquiry_model_1 = require("./inquiry.model");
const inquiry_validation_1 = require("./inquiry.validation");
const appError_1 = require("../../errors/appError");
const movies_model_1 = __importDefault(require("../movies/movies.model"));
const createInquiry = (req, res, next) => __awaiter(void 0, void 0, void 0, function* () {
    try {
        const { name, email, phone, purpose, message, movieId, movieTitle, vendorId } = req.body;
        const validated = inquiry_validation_1.inquiryCreateValidation.parse({
            name,
            email,
            phone,
            purpose,
            message,
            movieId: typeof movieId === 'string' && movieId.trim() ? movieId.trim() : undefined,
            movieTitle: typeof movieTitle === 'string' && movieTitle.trim() ? movieTitle.trim() : undefined,
            vendorId: typeof vendorId === 'string' && vendorId.trim() ? vendorId.trim() : undefined,
        });
        let resolvedMovieId = null;
        let resolvedMovieTitle = validated.movieTitle || '';
        let resolvedVendorId = null;
        if (validated.movieId && mongoose_1.default.Types.ObjectId.isValid(validated.movieId)) {
            resolvedMovieId = new mongoose_1.default.Types.ObjectId(validated.movieId);
            const movie = yield movies_model_1.default.findById(resolvedMovieId).select('title vendorId');
            if (movie) {
                resolvedMovieTitle = movie.title || resolvedMovieTitle;
                if (movie.vendorId) {
                    resolvedVendorId = new mongoose_1.default.Types.ObjectId(String(movie.vendorId));
                }
            }
        }
        if (!resolvedVendorId && validated.vendorId && mongoose_1.default.Types.ObjectId.isValid(validated.vendorId)) {
            resolvedVendorId = new mongoose_1.default.Types.ObjectId(validated.vendorId);
        }
        const item = new inquiry_model_1.Inquiry({
            name: validated.name,
            email: validated.email,
            phone: validated.phone,
            purpose: validated.purpose,
            message: validated.message,
            movieId: resolvedMovieId,
            movieTitle: resolvedMovieTitle,
            vendorId: resolvedVendorId,
        });
        yield item.save();
        res.status(201).json({
            success: true,
            statusCode: 201,
            message: 'Inquiry submitted successfully',
            data: item,
        });
    }
    catch (error) {
        next(error);
    }
});
exports.createInquiry = createInquiry;
const getAllInquiries = (req, res, next) => __awaiter(void 0, void 0, void 0, function* () {
    try {
        const user = req.user;
        const { purpose, movieId } = req.query;
        const filter = { isDeleted: false };
        if (purpose)
            filter.purpose = purpose;
        if (movieId && mongoose_1.default.Types.ObjectId.isValid(movieId)) {
            filter.movieId = new mongoose_1.default.Types.ObjectId(movieId);
        }
        // Vendors only see enquiries for their own Film Trade movies or directly addressed to them
        if (user && user.role === 'vendor') {
            const vendorMovieIds = yield movies_model_1.default.find({ vendorId: user._id }).distinct('_id');
            const scopeConditions = [{ vendorId: user._id }];
            if (vendorMovieIds.length > 0) {
                scopeConditions.push({ movieId: { $in: vendorMovieIds } });
            }
            filter.$or = scopeConditions;
        }
        const items = yield inquiry_model_1.Inquiry.find(filter)
            .populate('movieId', 'title posterUrl')
            .sort({ createdAt: -1 });
        res.json({
            success: true,
            statusCode: 200,
            message: items.length ? 'Inquiries retrieved successfully' : 'No inquiries found',
            data: items,
        });
    }
    catch (error) {
        next(error);
    }
});
exports.getAllInquiries = getAllInquiries;
const getInquiryById = (req, res, next) => __awaiter(void 0, void 0, void 0, function* () {
    try {
        const user = req.user;
        const item = yield inquiry_model_1.Inquiry.findOne({ _id: req.params.id, isDeleted: false })
            .populate('movieId', 'title posterUrl vendorId');
        if (!item)
            return next(new appError_1.appError('Inquiry not found', 404));
        if (user && user.role === 'vendor') {
            const directVendorId = item.vendorId ? String(item.vendorId) : '';
            const populatedMovieVendorId = item.movieId && typeof item.movieId === 'object' && item.movieId.vendorId
                ? String(item.movieId.vendorId)
                : '';
            const userId = String(user._id);
            if (directVendorId !== userId && populatedMovieVendorId !== userId) {
                return next(new appError_1.appError('You do not have permission to perform this action', 403));
            }
        }
        res.json({
            success: true,
            statusCode: 200,
            message: 'Inquiry retrieved successfully',
            data: item,
        });
    }
    catch (error) {
        next(error);
    }
});
exports.getInquiryById = getInquiryById;
const updateInquiryById = (req, res, next) => __awaiter(void 0, void 0, void 0, function* () {
    try {
        const { id } = req.params;
        const existing = yield inquiry_model_1.Inquiry.findOne({ _id: id, isDeleted: false });
        if (!existing)
            return next(new appError_1.appError('Inquiry not found', 404));
        const { name, email, phone, purpose, message, movieId, movieTitle } = req.body;
        const updateData = {};
        if (name !== undefined)
            updateData.name = name;
        if (email !== undefined)
            updateData.email = email;
        if (phone !== undefined)
            updateData.phone = phone;
        if (purpose !== undefined)
            updateData.purpose = purpose;
        if (message !== undefined)
            updateData.message = message;
        if (movieId !== undefined)
            updateData.movieId = movieId;
        if (movieTitle !== undefined)
            updateData.movieTitle = movieTitle;
        const validated = inquiry_validation_1.inquiryUpdateValidation.parse(updateData);
        const updated = yield inquiry_model_1.Inquiry.findByIdAndUpdate(id, validated, { new: true });
        res.json({
            success: true,
            statusCode: 200,
            message: 'Inquiry updated successfully',
            data: updated,
        });
    }
    catch (error) {
        next(error);
    }
});
exports.updateInquiryById = updateInquiryById;
const deleteInquiryById = (req, res, next) => __awaiter(void 0, void 0, void 0, function* () {
    try {
        const updated = yield inquiry_model_1.Inquiry.findOneAndUpdate({ _id: req.params.id, isDeleted: false }, { isDeleted: true }, { new: true });
        if (!updated)
            return next(new appError_1.appError('Inquiry not found', 404));
        res.json({
            success: true,
            statusCode: 200,
            message: 'Inquiry deleted successfully',
            data: updated,
        });
    }
    catch (error) {
        next(error);
    }
});
exports.deleteInquiryById = deleteInquiryById;
