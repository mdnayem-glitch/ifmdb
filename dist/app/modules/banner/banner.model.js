"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.Banner = void 0;
const mongoose_1 = __importStar(require("mongoose"));
const requiredString = { type: String, required: true, trim: true };
const BannerSchema = new mongoose_1.Schema({
    movieNameImg: requiredString,
    movieName: requiredString,
    MovieBanner: requiredString,
    duration: requiredString,
    releaseYr: requiredString,
    Language: requiredString,
    certidied: requiredString,
    shortDesc: requiredString,
    tags: requiredString,
    bannerType: {
        type: String,
        enum: ["home", "film_mart", "events", "watch_movies"],
        required: true,
        default: "home",
    },
    platform: {
        type: String,
        enum: ["web", "mobile", "both"],
        required: true,
        default: "both",
    },
    isActive: { type: Boolean, default: true },
    order: { type: Number, default: 0 },
    isDeleted: { type: Boolean, default: false },
}, {
    timestamps: true,
    toJSON: {
        transform: function (_doc, ret) {
            ret.createdAt = new Date(ret.createdAt).toLocaleString("en-IN", {
                timeZone: "Asia/Kolkata",
            });
            ret.updatedAt = new Date(ret.updatedAt).toLocaleString("en-IN", {
                timeZone: "Asia/Kolkata",
            });
            return ret;
        },
    },
});
BannerSchema.index({ isDeleted: 1, isActive: 1, bannerType: 1, order: 1, createdAt: -1 });
BannerSchema.index({ isDeleted: 1, order: 1, createdAt: -1 });
exports.Banner = mongoose_1.default.model("Banner", BannerSchema);
