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
exports.updateAboutUs = exports.getAboutUs = void 0;
const about_us_model_1 = require("./about-us.model");
const about_us_validation_1 = require("./about-us.validation");
// There is only one About Us document; create it with defaults if missing.
const findOrCreate = () => __awaiter(void 0, void 0, void 0, function* () { var _a; return (_a = (yield about_us_model_1.AboutUs.findOne())) !== null && _a !== void 0 ? _a : (yield about_us_model_1.AboutUs.create({})); });
const getAboutUs = (_req, res, next) => __awaiter(void 0, void 0, void 0, function* () {
    try {
        const aboutUs = yield findOrCreate();
        res.json({
            success: true,
            statusCode: 200,
            message: "About Us retrieved successfully",
            data: aboutUs,
        });
    }
    catch (error) {
        next(error);
    }
});
exports.getAboutUs = getAboutUs;
const updateAboutUs = (req, res, next) => __awaiter(void 0, void 0, void 0, function* () {
    try {
        const data = about_us_validation_1.AboutUsValidation.parse(req.body);
        const aboutUs = yield findOrCreate();
        aboutUs.set(data);
        yield aboutUs.save();
        res.json({
            success: true,
            statusCode: 200,
            message: "About Us updated successfully",
            data: aboutUs,
        });
    }
    catch (error) {
        next(error);
    }
});
exports.updateAboutUs = updateAboutUs;
