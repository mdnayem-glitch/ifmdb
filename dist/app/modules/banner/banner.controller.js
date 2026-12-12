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
exports.deleteBannerById = exports.updateBannerById = exports.getBannerById = exports.getAllBanners = exports.createBanner = void 0;
const banner_model_1 = require("./banner.model");
const banner_validation_1 = require("./banner.validation");
const appError_1 = require("../../errors/appError");
const cloudinary_1 = require("../../config/cloudinary");
const lean_1 = require("../../utils/lean");
const getFiles = (req) => {
    var _a, _b, _c, _d;
    const files = (req.files || {});
    return {
        movieNameImg: (_b = (_a = files.movieNameImg) === null || _a === void 0 ? void 0 : _a[0]) === null || _b === void 0 ? void 0 : _b.path,
        MovieBanner: (_d = (_c = files.MovieBanner) === null || _c === void 0 ? void 0 : _c[0]) === null || _d === void 0 ? void 0 : _d.path,
    };
};
// Gets the Cloudinary public_id (including folder) from the image URL
const deleteImage = (url) => __awaiter(void 0, void 0, void 0, function* () {
    var _a;
    const publicId = (_a = url === null || url === void 0 ? void 0 : url.match(/\/upload\/(?:v\d+\/)?(.+)\.[^./]+$/)) === null || _a === void 0 ? void 0 : _a[1];
    if (!publicId)
        return;
    try {
        yield cloudinary_1.cloudinary.uploader.destroy(publicId);
    }
    catch (err) {
        console.error("Cloudinary delete failed:", err);
    }
});
const deleteUploads = (req) => __awaiter(void 0, void 0, void 0, function* () {
    yield Promise.all(Object.values(getFiles(req)).map(deleteImage));
});
const getBody = (req) => {
    const b = req.body;
    const data = {};
    const keys = [
        "movieName",
        "duration",
        "releaseYr",
        "Language",
        "certidied",
        "shortDesc",
        "tags",
        "bannerType",
        "platform",
    ];
    keys.forEach((key) => {
        if (b[key] !== undefined)
            data[key] = b[key];
    });
    if (b.isActive !== undefined)
        data.isActive = b.isActive === "true" || b.isActive === true;
    if (b.order !== undefined && b.order !== "")
        data.order = Number(b.order);
    return data;
};
const createBanner = (req, res, next) => __awaiter(void 0, void 0, void 0, function* () {
    try {
        const images = getFiles(req);
        if (!images.movieNameImg || !images.MovieBanner) {
            yield deleteUploads(req);
            next(new appError_1.appError("Movie name image and movie banner are both required", 400));
            return;
        }
        const validated = banner_validation_1.bannerValidation.parse(Object.assign(Object.assign({}, getBody(req)), images));
        const banner = yield banner_model_1.Banner.create(validated);
        res
            .status(201)
            .json({
            success: true,
            statusCode: 201,
            message: "Banner created successfully",
            data: banner,
        });
    }
    catch (error) {
        yield deleteUploads(req);
        next(error);
    }
});
exports.createBanner = createBanner;
const getAllBanners = (req, res, next) => __awaiter(void 0, void 0, void 0, function* () {
    try {
        const { active, bannerType, platform } = req.query;
        const filter = { isDeleted: false };
        if (active === "true")
            filter.isActive = true;
        if (bannerType)
            filter.bannerType = bannerType;
        if (platform && platform !== "all")
            filter.platform = { $in: [platform, "both"] };
        const banners = (0, lean_1.formatISTTimestampsList)(yield banner_model_1.Banner.find(filter)
            .sort({ order: 1, createdAt: -1 })
            .lean({ defaults: true }));
        res.json({
            success: true,
            statusCode: 200,
            message: banners.length
                ? "Banners retrieved successfully"
                : "No banners found",
            data: banners,
        });
    }
    catch (error) {
        next(error);
    }
});
exports.getAllBanners = getAllBanners;
const getBannerById = (req, res, next) => __awaiter(void 0, void 0, void 0, function* () {
    try {
        const banner = (0, lean_1.formatISTTimestamps)(yield banner_model_1.Banner.findOne({
            _id: req.params.id,
            isDeleted: false,
        }).lean({ defaults: true }));
        if (!banner) {
            next(new appError_1.appError("Banner not found", 404));
            return;
        }
        res.json({
            success: true,
            statusCode: 200,
            message: "Banner retrieved successfully",
            data: banner,
        });
    }
    catch (error) {
        next(error);
    }
});
exports.getBannerById = getBannerById;
const updateBannerById = (req, res, next) => __awaiter(void 0, void 0, void 0, function* () {
    try {
        const banner = yield banner_model_1.Banner.findOne({
            _id: req.params.id,
            isDeleted: false,
        })
            .select("_id movieNameImg MovieBanner")
            .lean();
        if (!banner) {
            yield deleteUploads(req);
            next(new appError_1.appError("Banner not found", 404));
            return;
        }
        const images = getFiles(req);
        const data = getBody(req);
        if (images.movieNameImg)
            data.movieNameImg = images.movieNameImg;
        if (images.MovieBanner)
            data.MovieBanner = images.MovieBanner;
        const validated = banner_validation_1.bannerUpdateValidation.parse(data);
        const oldNameImg = banner.movieNameImg;
        const oldBanner = banner.MovieBanner;
        const updated = yield banner_model_1.Banner.findByIdAndUpdate(banner._id, validated, {
            new: true,
            runValidators: true,
        });
        // Delete old images only after the update succeeds
        if (images.movieNameImg)
            yield deleteImage(oldNameImg);
        if (images.MovieBanner)
            yield deleteImage(oldBanner);
        res.json({
            success: true,
            statusCode: 200,
            message: "Banner updated successfully",
            data: updated,
        });
    }
    catch (error) {
        yield deleteUploads(req);
        next(error);
    }
});
exports.updateBannerById = updateBannerById;
const deleteBannerById = (req, res, next) => __awaiter(void 0, void 0, void 0, function* () {
    try {
        const banner = yield banner_model_1.Banner.findOneAndUpdate({ _id: req.params.id, isDeleted: false }, { isDeleted: true }, { new: true });
        if (!banner) {
            next(new appError_1.appError("Banner not found", 404));
            return;
        }
        res.json({
            success: true,
            statusCode: 200,
            message: "Banner deleted successfully",
            data: banner,
        });
    }
    catch (error) {
        next(error);
    }
});
exports.deleteBannerById = deleteBannerById;
