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
exports.updateGeneralSettings = exports.getGeneralSettings = void 0;
const general_settings_model_1 = require("./general-settings.model");
const general_settings_validation_1 = require("./general-settings.validation");
const lean_1 = require("../../utils/lean");
// Upload field names that map 1:1 to model fields
const FILE_FIELDS = [
    "logo",
    "favicon",
    "googlePlayImg",
    "applePlayImg",
];
const getGeneralSettings = (req, res, next) => __awaiter(void 0, void 0, void 0, function* () {
    try {
        let settings = (0, lean_1.formatISTTimestamps)(yield general_settings_model_1.GeneralSettings.findOne().lean({ defaults: true }));
        if (!settings) {
            settings = yield general_settings_model_1.GeneralSettings.create({});
        }
        res.json({
            success: true,
            statusCode: 200,
            message: "General settings retrieved successfully",
            data: settings,
        });
    }
    catch (error) {
        next(error);
    }
});
exports.getGeneralSettings = getGeneralSettings;
const updateGeneralSettings = (req, res, next) => __awaiter(void 0, void 0, void 0, function* () {
    var _a;
    try {
        const validated = general_settings_validation_1.generalSettingsValidation.parse(req.body || {});
        const update = Object.assign({}, validated);
        // Uploaded images: take the Cloudinary URL from each file field
        const files = (req.files || {});
        for (const field of FILE_FIELDS) {
            const file = (_a = files[field]) === null || _a === void 0 ? void 0 : _a[0];
            if (file)
                update[field] = file.path;
        }
        let settings = yield general_settings_model_1.GeneralSettings.findOne();
        if (!settings) {
            settings = yield general_settings_model_1.GeneralSettings.create(update);
        }
        else {
            Object.assign(settings, update);
            yield settings.save();
        }
        res.json({
            success: true,
            statusCode: 200,
            message: "General settings updated successfully",
            data: settings,
        });
    }
    catch (error) {
        next(error);
    }
});
exports.updateGeneralSettings = updateGeneralSettings;
