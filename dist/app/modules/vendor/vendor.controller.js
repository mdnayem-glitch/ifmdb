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
exports.unblockVendorApplication = exports.blockVendorApplication = exports.deleteVendorApplication = exports.decideVendorApplication = exports.getVendorApplicationById = exports.listVendorApplications = exports.createVendorApplication = exports.validateVendorApplication = exports.updatePlatformSetting = exports.getPlatformSettings = exports.deleteVendorPackage = exports.updateVendorPackage = exports.getVendorPackageById = exports.listVendorPackages = exports.createVendorPackage = void 0;
const vendor_model_1 = require("./vendor.model");
const vendorPackage_model_1 = require("./vendorPackage.model");
const platformSettings_model_1 = require("./platformSettings.model");
const auth_model_1 = require("../auth/auth.model");
const vendor_validation_1 = require("./vendor.validation");
const appError_1 = require("../../errors/appError");
const emailService_1 = require("../../services/emailService");
const whatsappService_1 = require("../../services/whatsappService");
const vendor_block_util_1 = require("./vendor-block.util");
const subscription_util_1 = require("./subscription.util");
// ============ VENDOR PACKAGES ============
const createVendorPackage = (req, res, next) => __awaiter(void 0, void 0, void 0, function* () {
    try {
        const { name, description, price, duration, durationType, features, isPopular, sortOrder, isActive, countryPricing } = req.body;
        const existing = yield vendorPackage_model_1.VendorPackage.findOne({ name });
        if (existing)
            return next(new appError_1.appError('Package with this name already exists', 400));
        const doc = yield vendorPackage_model_1.VendorPackage.create({
            name,
            description,
            price,
            duration,
            durationType,
            features: features || [],
            isPopular: isPopular || false,
            isActive: isActive !== undefined ? isActive : true,
            sortOrder: sortOrder || 0,
            countryPricing: countryPricing || [],
        });
        res.status(201).json({ success: true, statusCode: 201, message: 'Package created successfully', data: doc });
    }
    catch (error) {
        next(error);
    }
});
exports.createVendorPackage = createVendorPackage;
const listVendorPackages = (req, res, next) => __awaiter(void 0, void 0, void 0, function* () {
    try {
        const { activeOnly } = req.query;
        const filter = {};
        if (activeOnly === 'true')
            filter.isActive = true;
        const packages = yield vendorPackage_model_1.VendorPackage.find(filter).sort({ sortOrder: 1, price: 1 });
        res.json({ success: true, statusCode: 200, message: 'Packages retrieved', data: packages });
    }
    catch (error) {
        next(error);
    }
});
exports.listVendorPackages = listVendorPackages;
const getVendorPackageById = (req, res, next) => __awaiter(void 0, void 0, void 0, function* () {
    try {
        const pkg = yield vendorPackage_model_1.VendorPackage.findById(req.params.id);
        if (!pkg)
            return next(new appError_1.appError('Package not found', 404));
        res.json({ success: true, statusCode: 200, message: 'Package retrieved', data: pkg });
    }
    catch (error) {
        next(error);
    }
});
exports.getVendorPackageById = getVendorPackageById;
const updateVendorPackage = (req, res, next) => __awaiter(void 0, void 0, void 0, function* () {
    try {
        const pkg = yield vendorPackage_model_1.VendorPackage.findByIdAndUpdate(req.params.id, req.body, { new: true, runValidators: true });
        if (!pkg)
            return next(new appError_1.appError('Package not found', 404));
        res.json({ success: true, statusCode: 200, message: 'Package updated', data: pkg });
    }
    catch (error) {
        next(error);
    }
});
exports.updateVendorPackage = updateVendorPackage;
const deleteVendorPackage = (req, res, next) => __awaiter(void 0, void 0, void 0, function* () {
    try {
        const pkg = yield vendorPackage_model_1.VendorPackage.findByIdAndDelete(req.params.id);
        if (!pkg)
            return next(new appError_1.appError('Package not found', 404));
        res.json({ success: true, statusCode: 200, message: 'Package deleted' });
    }
    catch (error) {
        next(error);
    }
});
exports.deleteVendorPackage = deleteVendorPackage;
// ============ PLATFORM SETTINGS ============
const getPlatformSettings = (req, res, next) => __awaiter(void 0, void 0, void 0, function* () {
    var _a, _b;
    try {
        // Ensure defaults exist
        yield ((_b = (_a = platformSettings_model_1.PlatformSettings).ensureDefaults) === null || _b === void 0 ? void 0 : _b.call(_a));
        const settings = yield platformSettings_model_1.PlatformSettings.find({});
        res.json({ success: true, statusCode: 200, message: 'Settings retrieved', data: settings });
    }
    catch (error) {
        next(error);
    }
});
exports.getPlatformSettings = getPlatformSettings;
const updatePlatformSetting = (req, res, next) => __awaiter(void 0, void 0, void 0, function* () {
    var _a;
    try {
        const { key, value } = req.body;
        const setting = yield platformSettings_model_1.PlatformSettings.findOneAndUpdate({ key }, { value, updatedBy: (_a = req.user) === null || _a === void 0 ? void 0 : _a._id }, { new: true });
        if (!setting)
            return next(new appError_1.appError('Setting not found', 404));
        res.json({ success: true, statusCode: 200, message: 'Setting updated', data: setting });
    }
    catch (error) {
        next(error);
    }
});
exports.updatePlatformSetting = updatePlatformSetting;
// ============ VENDOR APPLICATIONS ============
/**
 * Shared uniqueness checks for vendor apply (validate + create).
 * Ticket scanner accounts live in a separate collection and do not affect this.
 */
const getVendorApplicationConflicts = (data) => __awaiter(void 0, void 0, void 0, function* () {
    const errors = [];
    const { email, phone, gstNumber } = data;
    if (email) {
        const existingAppByEmail = yield vendor_model_1.VendorApplication.findOne({
            email,
            status: { $in: ['pending', 'approved'] },
        });
        if (existingAppByEmail) {
            errors.push('An application with this email already exists');
        }
        const existingUserByEmail = yield auth_model_1.User.findOne({ email, role: 'vendor' });
        if (existingUserByEmail) {
            errors.push('A vendor account with this email already exists');
        }
    }
    if (phone) {
        const existingAppByPhone = yield vendor_model_1.VendorApplication.findOne({
            phone,
            status: { $in: ['pending', 'approved'] },
        });
        if (existingAppByPhone) {
            errors.push('An application with this phone number already exists');
        }
        const existingUserByPhone = yield auth_model_1.User.findOne({ phone, role: 'vendor' });
        if (existingUserByPhone) {
            errors.push('A vendor account with this phone number already exists');
        }
    }
    // GST is unique among active applications only (rejected apps can re-apply)
    if (gstNumber) {
        const existingAppByGst = yield vendor_model_1.VendorApplication.findOne({
            gstNumber,
            status: { $in: ['pending', 'approved'] },
        });
        if (existingAppByGst) {
            errors.push(`An application with this GST number already exists (${existingAppByGst.status}). Use a different GST number, or wait until the previous application is rejected.`);
        }
    }
    return errors;
});
const validateVendorApplication = (req, res, next) => __awaiter(void 0, void 0, void 0, function* () {
    try {
        const { vendorName, businessType, gstNumber, country, address, email, phone } = req.body;
        const parsed = vendor_validation_1.vendorCreateValidation.safeParse({
            vendorName,
            businessType,
            gstNumber,
            country,
            address,
            email,
            phone,
        });
        if (!parsed.success) {
            const errors = parsed.error.issues.map((e) => e.message);
            return res.status(400).json({
                success: false,
                statusCode: 400,
                message: errors[0],
                errors,
                isValid: false,
            });
        }
        const { email: validatedEmail, phone: validatedPhone, gstNumber: validatedGst } = parsed.data;
        const errors = yield getVendorApplicationConflicts({
            email: validatedEmail,
            phone: validatedPhone,
            gstNumber: validatedGst,
        });
        if (errors.length > 0) {
            return res.status(400).json({
                success: false,
                statusCode: 400,
                message: errors[0], // Return first error as main message
                errors: errors,
                isValid: false,
            });
        }
        res.json({
            success: true,
            statusCode: 200,
            message: 'Validation passed',
            isValid: true,
        });
    }
    catch (error) {
        next(error);
    }
});
exports.validateVendorApplication = validateVendorApplication;
const createVendorApplication = (req, res, next) => __awaiter(void 0, void 0, void 0, function* () {
    var _a, _b, _c, _d, _e, _f, _g;
    try {
        const { vendorName, businessType, gstNumber, panNumber, country, address, email, phone, password, selectedServices, paymentInfo } = req.body;
        // Validate password
        if (!password || typeof password !== 'string' || password.trim().length < 8) {
            return next(new appError_1.appError('Password must be at least 8 characters', 400));
        }
        // Validate base fields (must match pre-payment validation)
        const validated = vendor_validation_1.vendorCreateValidation.parse({ vendorName, businessType, gstNumber, country, address, email, phone });
        // Same uniqueness rules as /applications/validate (email, phone, GST)
        const conflicts = yield getVendorApplicationConflicts({
            email: validated.email,
            phone: validated.phone,
            gstNumber: validated.gstNumber,
        });
        if (conflicts.length > 0) {
            return next(new appError_1.appError(conflicts[0], 400));
        }
        // Parse services
        let services = [];
        let totalAmount = 0;
        let requiresPayment = false;
        if (selectedServices) {
            const parsedServices = typeof selectedServices === 'string' ? JSON.parse(selectedServices) : selectedServices;
            for (const svc of parsedServices) {
                const serviceData = { serviceType: svc.serviceType };
                if (svc.serviceType === 'film_trade' && svc.packageId) {
                    const pkg = yield vendorPackage_model_1.VendorPackage.findById(svc.packageId);
                    if (pkg) {
                        serviceData.packageId = pkg._id;
                        serviceData.packageName = pkg.name;
                        serviceData.packagePrice = pkg.price;
                        totalAmount += pkg.price;
                        requiresPayment = true;
                    }
                }
                else if (svc.serviceType === 'events') {
                    if (svc.isGovernmentEvent) {
                        serviceData.isGovernmentEvent = true;
                        serviceData.platformFee = 10;
                    }
                    else {
                        serviceData.isGovernmentEvent = false;
                        const setting = yield platformSettings_model_1.PlatformSettings.findOne({ key: 'event_platform_fee' });
                        serviceData.platformFee = (setting === null || setting === void 0 ? void 0 : setting.value) || 20;
                    }
                }
                else if (svc.serviceType === 'movie_watch') {
                    const setting = yield platformSettings_model_1.PlatformSettings.findOne({ key: 'movie_watch_platform_fee' });
                    serviceData.platformFee = (setting === null || setting === void 0 ? void 0 : setting.value) || 50;
                }
                services.push(serviceData);
            }
        }
        // Build file URLs if provided via multer upload.fields
        const files = req.files;
        const aadharFrontUrl = ((_b = (_a = files === null || files === void 0 ? void 0 : files.aadharFrontUrl) === null || _a === void 0 ? void 0 : _a[0]) === null || _b === void 0 ? void 0 : _b.path) || '';
        const aadharBackUrl = ((_d = (_c = files === null || files === void 0 ? void 0 : files.aadharBackUrl) === null || _c === void 0 ? void 0 : _c[0]) === null || _d === void 0 ? void 0 : _d.path) || '';
        const panImageUrl = ((_f = (_e = files === null || files === void 0 ? void 0 : files.panImageUrl) === null || _e === void 0 ? void 0 : _e[0]) === null || _f === void 0 ? void 0 : _f.path) || '';
        // Parse payment info if provided
        let parsedPaymentInfo;
        if (paymentInfo) {
            parsedPaymentInfo = typeof paymentInfo === 'string' ? JSON.parse(paymentInfo) : paymentInfo;
        }
        // Use vendor-chosen password to create/update vendor user account
        const vendorPassword = password.trim();
        let vendorUser = yield auth_model_1.User.findOne({
            $or: [{ email: validated.email }, { phone: validated.phone }],
        });
        if (vendorUser) {
            vendorUser.role = 'vendor';
            vendorUser.password = vendorPassword;
            vendorUser.name = vendorName;
            const serviceTypes = services.map((s) => s.serviceType);
            vendorUser.vendorServices = serviceTypes;
            yield vendorUser.save();
        }
        else {
            const serviceTypes = services.map((s) => s.serviceType);
            vendorUser = yield auth_model_1.User.create({
                name: vendorName,
                email: validated.email,
                phone: validated.phone,
                password: vendorPassword,
                role: 'vendor',
                authProvider: 'local',
                vendorServices: serviceTypes,
            });
        }
        // Auto-approve: set status to approved immediately
        const approvalDate = new Date();
        // Initialize film_trade subscription lifecycle at registration time
        for (const svc of services) {
            if (svc.serviceType !== 'film_trade' || !svc.packageId)
                continue;
            const pkg = yield vendorPackage_model_1.VendorPackage.findById(svc.packageId).lean();
            if (!pkg)
                continue;
            const days = (0, subscription_util_1.computeDurationDays)(pkg.duration, pkg.durationType);
            svc.subscriptionStart = approvalDate;
            svc.subscriptionEnd = (0, subscription_util_1.addDays)(approvalDate, days);
            svc.subscriptionStatus = 'active';
            svc.lastRenewedAt = approvalDate;
            svc.paymentHistory = [{
                    transactionId: parsedPaymentInfo === null || parsedPaymentInfo === void 0 ? void 0 : parsedPaymentInfo.transactionId,
                    amount: (parsedPaymentInfo === null || parsedPaymentInfo === void 0 ? void 0 : parsedPaymentInfo.amount) || svc.packagePrice || pkg.price,
                    status: (parsedPaymentInfo === null || parsedPaymentInfo === void 0 ? void 0 : parsedPaymentInfo.status) === 'completed' ? 'completed' : 'pending',
                    paymentMethod: parsedPaymentInfo === null || parsedPaymentInfo === void 0 ? void 0 : parsedPaymentInfo.paymentMethod,
                    paidAt: (parsedPaymentInfo === null || parsedPaymentInfo === void 0 ? void 0 : parsedPaymentInfo.paidAt) || approvalDate,
                    type: 'initial',
                    packageId: pkg._id,
                    packageName: pkg.name,
                    durationDays: days,
                    periodStart: approvalDate,
                    periodEnd: (0, subscription_util_1.addDays)(approvalDate, days),
                }];
        }
        const doc = yield vendor_model_1.VendorApplication.create(Object.assign(Object.assign({ userId: ((_g = req.user) === null || _g === void 0 ? void 0 : _g._id) || vendorUser._id }, validated), { aadharFrontUrl,
            aadharBackUrl,
            panImageUrl, selectedServices: services, paymentInfo: requiresPayment ? {
                amount: totalAmount,
                status: (parsedPaymentInfo === null || parsedPaymentInfo === void 0 ? void 0 : parsedPaymentInfo.status) || 'pending',
                transactionId: parsedPaymentInfo === null || parsedPaymentInfo === void 0 ? void 0 : parsedPaymentInfo.transactionId,
                paymentMethod: parsedPaymentInfo === null || parsedPaymentInfo === void 0 ? void 0 : parsedPaymentInfo.paymentMethod,
                paidAt: (parsedPaymentInfo === null || parsedPaymentInfo === void 0 ? void 0 : parsedPaymentInfo.status) === 'completed' ? new Date() : undefined,
            } : undefined, requiresPayment,
            totalAmount, 
            // Auto-approved on registration — no admin confirmation needed
            status: 'approved', approvedAt: approvalDate, vendorUserId: vendorUser._id }));
        (0, subscription_util_1.invalidateExpiredFilmTradeCache)();
        // Build service name list for the approval email
        const serviceNames = services.map((s) => {
            if (s.serviceType === 'film_trade')
                return `Film Trade (${s.packageName})`;
            if (s.serviceType === 'events')
                return `Events (${s.platformFee}% platform fee)`;
            if (s.serviceType === 'movie_watch')
                return `Movie Watch (${s.platformFee}% platform fee)`;
            return s.serviceType;
        });
        const panelUrl = 'https://panel.moviemart.org';
        // Send approval email with credentials in background
        (0, emailService_1.sendEmail)(Object.assign({ to: email }, emailService_1.emailTemplates.vendorApproved(vendorName, email, vendorPassword, serviceNames, panelUrl)))
            .catch((err) => console.error('Background approval email failed:', err));
        (0, whatsappService_1.sendWhatsAppMessage)({ phone, message: whatsappService_1.whatsappTemplates.vendorApproved(vendorName, email, vendorPassword, serviceNames, panelUrl) })
            .catch((err) => console.error('Background WhatsApp approval failed:', err));
        res.status(201).json({
            success: true,
            statusCode: 201,
            message: 'Vendor account created and approved successfully! You can now log in to your panel.',
            data: Object.assign(Object.assign({}, doc.toObject()), { tempCredentials: {
                    email: validated.email,
                    password: vendorPassword,
                    panelUrl,
                } }),
        });
    }
    catch (error) {
        next(error);
    }
});
exports.createVendorApplication = createVendorApplication;
const listVendorApplications = (req, res, next) => __awaiter(void 0, void 0, void 0, function* () {
    try {
        const { status, userId, search } = req.query;
        const filter = { isDeleted: false };
        if (status)
            filter.status = status;
        if (userId)
            filter.userId = userId;
        // Add search functionality - search by vendorName, email, phone, businessType
        if (search && search.trim()) {
            const searchRegex = new RegExp(search.trim(), 'i');
            filter.$or = [
                { vendorName: searchRegex },
                { email: searchRegex },
                { phone: searchRegex },
                { businessType: searchRegex },
                { gstNumber: searchRegex },
            ];
        }
        const items = yield vendor_model_1.VendorApplication.find(filter)
            .populate('selectedServices.packageId')
            // Populate the linked user account so the admin UI can show block state.
            .populate('vendorUserId', 'name email phone role isBlocked blockedAt blockedReason')
            .sort({ createdAt: -1 });
        res.json({
            success: true,
            statusCode: 200,
            message: items.length ? 'Vendor applications retrieved successfully' : 'No vendor applications found',
            data: items,
        });
    }
    catch (error) {
        next(error);
    }
});
exports.listVendorApplications = listVendorApplications;
const getVendorApplicationById = (req, res, next) => __awaiter(void 0, void 0, void 0, function* () {
    var _a, _b;
    try {
        const { id } = req.params;
        const item = yield vendor_model_1.VendorApplication.findOne({ _id: id, isDeleted: false })
            .populate('selectedServices.packageId');
        if (!item)
            return next(new appError_1.appError('Vendor application not found', 404));
        // If non-admin, only allow owner to view
        if (((_a = req.user) === null || _a === void 0 ? void 0 : _a.role) !== 'admin' && String(item.userId) !== String((_b = req.user) === null || _b === void 0 ? void 0 : _b._id)) {
            return next(new appError_1.appError('You do not have permission to view this application', 403));
        }
        res.json({ success: true, statusCode: 200, message: 'Vendor application retrieved successfully', data: item });
    }
    catch (error) {
        next(error);
    }
});
exports.getVendorApplicationById = getVendorApplicationById;
const decideVendorApplication = (req, res, next) => __awaiter(void 0, void 0, void 0, function* () {
    var _a, _b, _c, _d, _e, _f;
    try {
        const { id } = req.params;
        const { decision, rejectionReason } = vendor_validation_1.vendorDecisionValidation.parse(req.body);
        const item = yield vendor_model_1.VendorApplication.findOne({ _id: id, isDeleted: false });
        if (!item)
            return next(new appError_1.appError('Vendor application not found', 404));
        if (item.status !== 'pending')
            return next(new appError_1.appError('Application already processed', 400));
        // Check payment for film_trade if required
        if (decision === 'approve' && item.requiresPayment) {
            if (!item.paymentInfo || item.paymentInfo.status !== 'completed') {
                return next(new appError_1.appError('Payment not completed for this application', 400));
            }
        }
        if (decision === 'approve') {
            // Generate password and create vendor user
            const password = (0, emailService_1.generatePassword)();
            // Check if user already exists by email or phone
            let vendorUser = yield auth_model_1.User.findOne({
                $or: [
                    { email: item.email },
                    { phone: item.phone }
                ]
            });
            if (vendorUser) {
                // Update existing user to vendor
                vendorUser.role = 'vendor';
                vendorUser.password = password;
                // Update email/phone if different
                if (vendorUser.email !== item.email)
                    vendorUser.email = item.email;
                if (vendorUser.phone !== item.phone)
                    vendorUser.phone = item.phone;
                vendorUser.name = item.vendorName;
                // Add vendor services to user
                const serviceTypes = item.selectedServices.map(s => s.serviceType);
                vendorUser.vendorServices = serviceTypes;
                yield vendorUser.save();
            }
            else {
                // Create new vendor user
                const serviceTypes = item.selectedServices.map(s => s.serviceType);
                vendorUser = yield auth_model_1.User.create({
                    name: item.vendorName,
                    email: item.email,
                    phone: item.phone,
                    password,
                    role: 'vendor',
                    authProvider: 'local',
                    vendorServices: serviceTypes,
                });
            }
            item.status = 'approved';
            item.approvedAt = new Date();
            item.approvedBy = (_a = req.user) === null || _a === void 0 ? void 0 : _a._id;
            item.vendorUserId = vendorUser._id;
            // Initialize film_trade subscription lifecycle based on selected package
            const approvalDate = new Date();
            for (const svc of item.selectedServices) {
                if (svc.serviceType !== 'film_trade' || !svc.packageId)
                    continue;
                const pkg = yield vendorPackage_model_1.VendorPackage.findById(svc.packageId).lean();
                if (!pkg)
                    continue;
                const days = (0, subscription_util_1.computeDurationDays)(pkg.duration, pkg.durationType);
                svc.subscriptionStart = approvalDate;
                svc.subscriptionEnd = (0, subscription_util_1.addDays)(approvalDate, days);
                svc.subscriptionStatus = 'active';
                svc.lastRenewedAt = approvalDate;
                svc.paymentHistory = Array.isArray(svc.paymentHistory) ? svc.paymentHistory : [];
                svc.paymentHistory.push({
                    transactionId: (_b = item.paymentInfo) === null || _b === void 0 ? void 0 : _b.transactionId,
                    amount: ((_c = item.paymentInfo) === null || _c === void 0 ? void 0 : _c.amount) || svc.packagePrice || pkg.price,
                    status: ((_d = item.paymentInfo) === null || _d === void 0 ? void 0 : _d.status) === 'completed' ? 'completed' : 'pending',
                    paymentMethod: (_e = item.paymentInfo) === null || _e === void 0 ? void 0 : _e.paymentMethod,
                    paidAt: ((_f = item.paymentInfo) === null || _f === void 0 ? void 0 : _f.paidAt) || approvalDate,
                    type: 'initial',
                    packageId: pkg._id,
                    packageName: pkg.name,
                    durationDays: days,
                    periodStart: approvalDate,
                    periodEnd: (0, subscription_util_1.addDays)(approvalDate, days),
                });
            }
            item.markModified('selectedServices');
            yield item.save();
            (0, subscription_util_1.invalidateExpiredFilmTradeCache)();
            // Send approval email with credentials
            const serviceNames = item.selectedServices.map(s => {
                if (s.serviceType === 'film_trade')
                    return `Film Trade (${s.packageName})`;
                if (s.serviceType === 'events')
                    return `Events (${s.platformFee}% platform fee)`;
                if (s.serviceType === 'movie_watch')
                    return `Movie Watch (${s.platformFee}% platform fee)`;
                return s.serviceType;
            });
            const panelUrl = 'https://panel.moviemart.org';
            // console.log("vendor password is ", password)
            try {
                const template = emailService_1.emailTemplates.vendorApproved(item.vendorName, item.email, password, serviceNames, panelUrl);
                yield (0, emailService_1.sendEmail)(Object.assign({ to: item.email }, template));
            }
            catch (emailErr) {
                console.error('Failed to send approval email:', emailErr);
            }
            // Send WhatsApp approval message with credentials
            try {
                const whatsappMessage = whatsappService_1.whatsappTemplates.vendorApproved(item.vendorName, item.email, password, serviceNames, panelUrl);
                yield (0, whatsappService_1.sendWhatsAppMessage)({ phone: item.phone, message: whatsappMessage });
            }
            catch (whatsappErr) {
                console.error('Failed to send WhatsApp approval message:', whatsappErr);
            }
            res.json({
                success: true,
                statusCode: 200,
                message: 'Application approved. Credentials sent to vendor email.',
                data: item
            });
        }
        else {
            item.status = 'rejected';
            item.rejectionReason = rejectionReason || 'Not specified';
            yield item.save();
            // Send rejection email
            try {
                const template = emailService_1.emailTemplates.vendorRejected(item.vendorName, item.rejectionReason);
                yield (0, emailService_1.sendEmail)(Object.assign({ to: item.email }, template));
            }
            catch (emailErr) {
                console.error('Failed to send rejection email:', emailErr);
            }
            // Send WhatsApp rejection message
            try {
                const whatsappMessage = whatsappService_1.whatsappTemplates.vendorRejected(item.vendorName, item.rejectionReason);
                yield (0, whatsappService_1.sendWhatsAppMessage)({ phone: item.phone, message: whatsappMessage });
            }
            catch (whatsappErr) {
                console.error('Failed to send WhatsApp rejection message:', whatsappErr);
            }
            res.json({ success: true, statusCode: 200, message: 'Application rejected', data: item });
        }
    }
    catch (error) {
        next(error);
    }
});
exports.decideVendorApplication = decideVendorApplication;
const deleteVendorApplication = (req, res, next) => __awaiter(void 0, void 0, void 0, function* () {
    try {
        const { id } = req.params;
        const item = yield vendor_model_1.VendorApplication.findById(id);
        if (!item)
            return next(new appError_1.appError('Vendor application not found', 404));
        // If vendor was approved, also delete the associated User account
        let userDeleted = false;
        if (item.status === 'approved' && item.vendorUserId) {
            const deletedUser = yield auth_model_1.User.findByIdAndDelete(item.vendorUserId);
            if (deletedUser) {
                userDeleted = true;
            }
        }
        // Soft delete the application
        item.isDeleted = true;
        yield item.save();
        res.json({
            success: true,
            statusCode: 200,
            message: userDeleted
                ? 'Application and vendor account deleted successfully'
                : 'Application deleted successfully',
            data: { userDeleted }
        });
    }
    catch (error) {
        next(error);
    }
});
exports.deleteVendorApplication = deleteVendorApplication;
// ============ VENDOR BLOCK / UNBLOCK ============
// Admin toggles the block flag on the linked User account for a vendor application.
// When blocked:
//   • the vendor cannot log in (see loginController)
//   • all content owned by this vendor is hidden from public listings
//     (events, movies, watch-videos) via getBlockedVendorUserIds()
const resolveVendorUserId = (app) => __awaiter(void 0, void 0, void 0, function* () {
    if (app.vendorUserId)
        return String(app.vendorUserId);
    // Fallback: find the user by email/phone with role 'vendor'
    const fallback = yield auth_model_1.User.findOne({
        role: 'vendor',
        $or: [{ email: app.email }, { phone: app.phone }],
    }).select('_id');
    return fallback ? String(fallback._id) : null;
});
const blockVendorApplication = (req, res, next) => __awaiter(void 0, void 0, void 0, function* () {
    try {
        const { id } = req.params;
        const { reason } = (req.body || {});
        const app = yield vendor_model_1.VendorApplication.findOne({ _id: id, isDeleted: false });
        if (!app)
            return next(new appError_1.appError('Vendor application not found', 404));
        if (app.status !== 'approved') {
            return next(new appError_1.appError('Only approved vendors can be blocked', 400));
        }
        const vendorUserId = yield resolveVendorUserId(app);
        if (!vendorUserId)
            return next(new appError_1.appError('Linked vendor account not found', 404));
        const updated = yield auth_model_1.User.findByIdAndUpdate(vendorUserId, {
            $set: {
                isBlocked: true,
                blockedAt: new Date(),
                blockedReason: (reason === null || reason === void 0 ? void 0 : reason.trim()) || '',
            },
        }, { new: true, select: '_id name email phone role isBlocked blockedAt blockedReason' });
        if (!updated)
            return next(new appError_1.appError('Linked vendor account not found', 404));
        (0, vendor_block_util_1.invalidateBlockedVendorCache)();
        res.json({
            success: true,
            statusCode: 200,
            message: 'Vendor blocked successfully',
            data: { application: app, vendorUser: updated },
        });
    }
    catch (error) {
        next(error);
    }
});
exports.blockVendorApplication = blockVendorApplication;
const unblockVendorApplication = (req, res, next) => __awaiter(void 0, void 0, void 0, function* () {
    try {
        const { id } = req.params;
        const app = yield vendor_model_1.VendorApplication.findOne({ _id: id, isDeleted: false });
        if (!app)
            return next(new appError_1.appError('Vendor application not found', 404));
        const vendorUserId = yield resolveVendorUserId(app);
        if (!vendorUserId)
            return next(new appError_1.appError('Linked vendor account not found', 404));
        const updated = yield auth_model_1.User.findByIdAndUpdate(vendorUserId, {
            $set: {
                isBlocked: false,
                blockedReason: '',
            },
            $unset: { blockedAt: 1 },
        }, { new: true, select: '_id name email phone role isBlocked blockedAt blockedReason' });
        if (!updated)
            return next(new appError_1.appError('Linked vendor account not found', 404));
        (0, vendor_block_util_1.invalidateBlockedVendorCache)();
        res.json({
            success: true,
            statusCode: 200,
            message: 'Vendor unblocked successfully',
            data: { application: app, vendorUser: updated },
        });
    }
    catch (error) {
        next(error);
    }
});
exports.unblockVendorApplication = unblockVendorApplication;
