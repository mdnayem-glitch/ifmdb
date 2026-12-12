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
Object.defineProperty(exports, "__esModule", { value: true });
exports.deleteAdvertiseById = exports.updateAdvertiseById = exports.getAdvertiseById = exports.getAllAdvertisements = exports.createAdvertise = void 0;
const advertise_model_1 = require("./advertise.model");
const lean_1 = require("../../utils/lean");
const advertise_validation_1 = require("./advertise.validation");
const appError_1 = require("../../errors/appError");
const createAdvertise = (req, res, next) => __awaiter(void 0, void 0, void 0, function* () {
    try {
        if (!req.file)
            return next(new appError_1.appError("Image is required", 400));
        const { title, subtitle, badge, btntext, status, link } = req.body;
        const validated = advertise_validation_1.advertiseCreateValidation.parse({
            title,
            subtitle,
            badge,
            btntext,
            image: req.file.path, // set by the cloudinary middleware
            status: status || undefined,
            link: link || undefined,
        });
        const ad = yield advertise_model_1.Advertise.create(validated);
        res.status(201).json({
            success: true,
            statusCode: 201,
            message: "Advertisement created successfully",
            data: ad,
        });
    }
    catch (error) {
        next(error);
    }
});
exports.createAdvertise = createAdvertise;
const getAllAdvertisements = (req, res, next) => __awaiter(void 0, void 0, void 0, function* () {
    try {
        const ads = (0, lean_1.formatISTTimestampsList)(yield advertise_model_1.Advertise.find({ isDeleted: false })
            .sort({
            createdAt: -1,
        })
            .lean({ defaults: true }));
        res.json({
            success: true,
            statusCode: 200,
            message: "Advertisements retrieved successfully",
            data: ads,
        });
    }
    catch (error) {
        next(error);
    }
});
exports.getAllAdvertisements = getAllAdvertisements;
const getAdvertiseById = (req, res, next) => __awaiter(void 0, void 0, void 0, function* () {
    try {
        const ad = (0, lean_1.formatISTTimestamps)(yield advertise_model_1.Advertise.findOne({
            _id: req.params.id,
            isDeleted: false,
        }).lean({ defaults: true }));
        if (!ad)
            return next(new appError_1.appError("Advertisement not found", 404));
        res.json({
            success: true,
            statusCode: 200,
            message: "Advertisement retrieved successfully",
            data: ad,
        });
    }
    catch (error) {
        next(error);
    }
});
exports.getAdvertiseById = getAdvertiseById;
const updateAdvertiseById = (req, res, next) => __awaiter(void 0, void 0, void 0, function* () {
    var _a;
    try {
        const ad = yield advertise_model_1.Advertise.findOne({
            _id: req.params.id,
            isDeleted: false,
        });
        if (!ad)
            return next(new appError_1.appError("Advertisement not found", 404));
        const { title, subtitle, badge, btntext, status, link } = req.body;
        const clearLink = link === ""; // empty string removes the link
        const validated = advertise_validation_1.advertiseUpdateValidation.parse({
            title,
            subtitle,
            badge,
            btntext,
            status: status || undefined,
            image: (_a = req.file) === null || _a === void 0 ? void 0 : _a.path,
            link: clearLink ? undefined : link,
        });
        // drop undefined fields so they don't overwrite existing values
        const update = Object.fromEntries(Object.entries(validated).filter(([, v]) => v !== undefined));
        if (clearLink)
            update.$unset = { link: 1 };
        if (Object.keys(update).length === 0) {
            return res.json({
                success: true,
                statusCode: 200,
                message: "No changes to update",
                data: ad,
            });
        }
        const updated = yield advertise_model_1.Advertise.findByIdAndUpdate(req.params.id, update, {
            new: true,
            runValidators: true,
        });
        res.json({
            success: true,
            statusCode: 200,
            message: "Advertisement updated successfully",
            data: updated,
        });
    }
    catch (error) {
        next(error);
    }
});
exports.updateAdvertiseById = updateAdvertiseById;
const deleteAdvertiseById = (req, res, next) => __awaiter(void 0, void 0, void 0, function* () {
    try {
        const ad = yield advertise_model_1.Advertise.findOneAndUpdate({ _id: req.params.id, isDeleted: false }, { isDeleted: true }, { new: true });
        if (!ad)
            return next(new appError_1.appError("Advertisement not found", 404));
        res.json({
            success: true,
            statusCode: 200,
            message: "Advertisement deleted successfully",
            data: ad,
        });
    }
    catch (error) {
        next(error);
    }
});
exports.deleteAdvertiseById = deleteAdvertiseById;
