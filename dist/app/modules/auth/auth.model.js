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
exports.User = void 0;
const mongoose_1 = __importStar(require("mongoose"));
const bcrypt_1 = __importDefault(require("bcrypt"));
const userCache_1 = require("../../utils/userCache");
const userSchema = new mongoose_1.Schema({
    name: { type: String },
    password: { type: String },
    phone: { type: String }, // Non-unique sparse index defined below via userSchema.index
    email: { type: String, sparse: true, unique: true },
    img: { type: String },
    role: { type: String, enum: ['admin', 'vendor', 'user'], default: 'user' },
    status: { type: String, enum: ['pending', 'active'], default: 'active' },
    otp: { type: String },
    otpExpires: { type: Date },
    googleId: { type: String, sparse: true, unique: true },
    appleId: { type: String, sparse: true, unique: true },
    authProvider: { type: String, enum: ['local', 'google', 'phone', 'apple'], default: 'local' },
    packageFeatures: {
        type: [String],
        default: []
    },
    vendorServices: {
        type: [String],
        enum: ['film_trade', 'events', 'movie_watch'],
        default: []
    },
    vendorActiveServices: {
        type: [String],
        enum: ['film_trade', 'events', 'movie_watch'],
        default: []
    },
    vendorApplicationId: {
        type: mongoose_1.default.Schema.Types.ObjectId,
        ref: 'VendorApplication'
    },
    // Block flag used by admin to disable vendor login and hide their content
    isBlocked: { type: Boolean, default: false, index: true },
    blockedAt: { type: Date },
    blockedReason: { type: String, default: '' },
    //   menuBookmarks: {
    //   type: [MenuBookmarkSchema],
    //   default: []
    // },
}, { timestamps: true });
userSchema.pre('save', function (next) {
    return __awaiter(this, void 0, void 0, function* () {
        if (!this.isModified('password')) {
            return next();
        }
        const salt = yield bcrypt_1.default.genSalt(10);
        this.password = yield bcrypt_1.default.hash(this.password, salt);
        next();
    });
});
userSchema.methods.comparePassword = function (password) {
    return __awaiter(this, void 0, void 0, function* () {
        return bcrypt_1.default.compare(password, this.password);
    });
};
// Add method to compare OTP
userSchema.methods.compareOtp = function (otp) {
    return this.otp === otp && this.otpExpires && this.otpExpires > new Date();
};
// Keep auth user LRU cache immediately consistent on any user write/delete
userSchema.post('save', function (doc) {
    if (doc === null || doc === void 0 ? void 0 : doc._id)
        (0, userCache_1.invalidateAuthUserCache)(doc._id);
});
userSchema.post('findOneAndUpdate', function (doc) {
    if (doc === null || doc === void 0 ? void 0 : doc._id)
        (0, userCache_1.invalidateAuthUserCache)(doc._id);
});
userSchema.post('findOneAndDelete', function (doc) {
    if (doc === null || doc === void 0 ? void 0 : doc._id)
        (0, userCache_1.invalidateAuthUserCache)(doc._id);
});
userSchema.post('updateOne', function () {
    var _a, _b, _c;
    const id = (_c = (_b = (_a = this).getQuery) === null || _b === void 0 ? void 0 : _b.call(_a)) === null || _c === void 0 ? void 0 : _c._id;
    if (id)
        (0, userCache_1.invalidateAuthUserCache)(id);
    else
        (0, userCache_1.clearAuthUserCache)();
});
userSchema.post('deleteOne', function () {
    var _a, _b, _c;
    const id = (_c = (_b = (_a = this).getQuery) === null || _b === void 0 ? void 0 : _b.call(_a)) === null || _c === void 0 ? void 0 : _c._id;
    if (id)
        (0, userCache_1.invalidateAuthUserCache)(id);
    else
        (0, userCache_1.clearAuthUserCache)();
});
// Indexes for fast login / OTP / dashboard queries
// Non-unique sparse index on phone (intentionally non-unique — see scripts/drop-phone-index.ts)
userSchema.index({ phone: 1 }, { sparse: true });
userSchema.index({ role: 1, createdAt: -1 });
userSchema.index({ createdAt: -1 });
exports.User = mongoose_1.default.model('User', userSchema);
