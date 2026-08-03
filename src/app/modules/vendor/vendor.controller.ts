import { NextFunction, Response } from 'express';
import { VendorApplication } from './vendor.model';
import { VendorPackage } from './vendorPackage.model';
import { PlatformSettings } from './platformSettings.model';
import { User } from '../auth/auth.model';
import { vendorCreateValidation, vendorDecisionValidation } from './vendor.validation';
import { appError } from '../../errors/appError';
import { userInterface } from '../../middlewares/userInterface';
import { sendEmail, generatePassword, emailTemplates } from '../../services/emailService';
import { sendWhatsAppMessage, whatsappTemplates } from '../../services/whatsappService';
import { invalidateBlockedVendorCache } from './vendor-block.util';
import { computeDurationDays, addDays, invalidateExpiredFilmTradeCache } from './subscription.util';

// ============ VENDOR PACKAGES ============
export const createVendorPackage = async (req: userInterface, res: Response, next: NextFunction) => {
  try {
    const { name, description, price, duration, durationType, features, isPopular, sortOrder, isActive, countryPricing } = req.body;
    
    const existing = await VendorPackage.findOne({ name });
    if (existing) return next(new appError('Package with this name already exists', 400));

    
    const doc = await VendorPackage.create({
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
  } catch (error) {
    next(error);
  }
};

export const listVendorPackages = async (req: userInterface, res: Response, next: NextFunction) => {
  try {
    const { activeOnly } = req.query;
    const filter: any = {};
    if (activeOnly === 'true') filter.isActive = true;
    
    const packages = await VendorPackage.find(filter).sort({ sortOrder: 1, price: 1 });
    res.json({ success: true, statusCode: 200, message: 'Packages retrieved', data: packages });
  } catch (error) {
    next(error);
  }
};

export const getVendorPackageById = async (req: userInterface, res: Response, next: NextFunction) => {
  try {
    const pkg = await VendorPackage.findById(req.params.id);
    if (!pkg) return next(new appError('Package not found', 404));
    res.json({ success: true, statusCode: 200, message: 'Package retrieved', data: pkg });
  } catch (error) {
    next(error);
  }
};

export const updateVendorPackage = async (req: userInterface, res: Response, next: NextFunction) => {
  try {
    const pkg = await VendorPackage.findByIdAndUpdate(req.params.id, req.body, { new: true, runValidators: true });
    if (!pkg) return next(new appError('Package not found', 404));
    res.json({ success: true, statusCode: 200, message: 'Package updated', data: pkg });
  } catch (error) {
    next(error);
  }
};

export const deleteVendorPackage = async (req: userInterface, res: Response, next: NextFunction) => {
  try {
    const pkg = await VendorPackage.findByIdAndDelete(req.params.id);
    if (!pkg) return next(new appError('Package not found', 404));
    res.json({ success: true, statusCode: 200, message: 'Package deleted' });
  } catch (error) {
    next(error);
  }
};

// ============ PLATFORM SETTINGS ============
export const getPlatformSettings = async (req: userInterface, res: Response, next: NextFunction) => {
  try {
    // Ensure defaults exist
    await (PlatformSettings as any).ensureDefaults?.();
    const settings = await PlatformSettings.find({});
    res.json({ success: true, statusCode: 200, message: 'Settings retrieved', data: settings });
  } catch (error) {
    next(error);
  }
};

export const updatePlatformSetting = async (req: userInterface, res: Response, next: NextFunction) => {
  try {
    const { key, value } = req.body;
    const setting = await PlatformSettings.findOneAndUpdate(
      { key },
      { value, updatedBy: req.user?._id },
      { new: true }
    );
    if (!setting) return next(new appError('Setting not found', 404));
    res.json({ success: true, statusCode: 200, message: 'Setting updated', data: setting });
  } catch (error) {
    next(error);
  }
};

// ============ VENDOR APPLICATIONS ============

/**
 * Shared uniqueness checks for vendor apply (validate + create).
 * Ticket scanner accounts live in a separate collection and do not affect this.
 */
const getVendorApplicationConflicts = async (data: {
  email?: string;
  phone?: string;
  gstNumber?: string;
}) => {
  const errors: string[] = [];
  const { email, phone, gstNumber } = data;

  if (email) {
    const existingAppByEmail = await VendorApplication.findOne({
      email,
      status: { $in: ['pending', 'approved'] },
    });
    if (existingAppByEmail) {
      errors.push('An application with this email already exists');
    }

    const existingUserByEmail = await User.findOne({ email, role: 'vendor' });
    if (existingUserByEmail) {
      errors.push('A vendor account with this email already exists');
    }
  }

  if (phone) {
    const existingAppByPhone = await VendorApplication.findOne({
      phone,
      status: { $in: ['pending', 'approved'] },
    });
    if (existingAppByPhone) {
      errors.push('An application with this phone number already exists');
    }

    const existingUserByPhone = await User.findOne({ phone, role: 'vendor' });
    if (existingUserByPhone) {
      errors.push('A vendor account with this phone number already exists');
    }
  }

  // GST is unique among active applications only (rejected apps can re-apply)
  if (gstNumber) {
    const existingAppByGst = await VendorApplication.findOne({
      gstNumber,
      status: { $in: ['pending', 'approved'] },
    });
    if (existingAppByGst) {
      errors.push(
        `An application with this GST number already exists (${existingAppByGst.status}). Use a different GST number, or wait until the previous application is rejected.`,
      );
    }
  }

  return errors;
};

export const validateVendorApplication = async (req: userInterface, res: Response, next: NextFunction) => {
  try {
    const { vendorName, businessType, gstNumber, country, address, email, phone } = req.body;

    const parsed = vendorCreateValidation.safeParse({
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
    const errors = await getVendorApplicationConflicts({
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
  } catch (error) {
    next(error);
  }
};

export const createVendorApplication = async (req: userInterface, res: Response, next: NextFunction) => {
  try {
    const { vendorName, businessType, gstNumber, panNumber, country, address, email, phone, password, selectedServices, paymentInfo } = req.body;

    // Validate password
    if (!password || typeof password !== 'string' || password.trim().length < 8) {
      return next(new appError('Password must be at least 8 characters', 400));
    }

    // Validate base fields (must match pre-payment validation)
    const validated = vendorCreateValidation.parse({ vendorName, businessType, gstNumber, country, address, email, phone });

    // Same uniqueness rules as /applications/validate (email, phone, GST)
    const conflicts = await getVendorApplicationConflicts({
      email: validated.email,
      phone: validated.phone,
      gstNumber: validated.gstNumber,
    });
    if (conflicts.length > 0) {
      return next(new appError(conflicts[0], 400));
    }

    // Parse services
    let services: any[] = [];
    let totalAmount = 0;
    let requiresPayment = false;

    if (selectedServices) {
      const parsedServices = typeof selectedServices === 'string' ? JSON.parse(selectedServices) : selectedServices;
      
      for (const svc of parsedServices) {
        const serviceData: any = { serviceType: svc.serviceType };
        
        if (svc.serviceType === 'film_trade' && svc.packageId) {
          const pkg = await VendorPackage.findById(svc.packageId);
          if (pkg) {
            serviceData.packageId = pkg._id;
            serviceData.packageName = pkg.name;
            serviceData.packagePrice = pkg.price;
            totalAmount += pkg.price;
            requiresPayment = true;
          }
        } else if (svc.serviceType === 'events') {
          if (svc.isGovernmentEvent) {
            serviceData.isGovernmentEvent = true;
            serviceData.platformFee = 10;
          } else {
            serviceData.isGovernmentEvent = false;
            const setting = await PlatformSettings.findOne({ key: 'event_platform_fee' });
            serviceData.platformFee = setting?.value || 20;
          }
        } else if (svc.serviceType === 'movie_watch') {
          const setting = await PlatformSettings.findOne({ key: 'movie_watch_platform_fee' });
          serviceData.platformFee = setting?.value || 50;
        }
        
        services.push(serviceData);
      }
    }

    // Build file URLs if provided via multer upload.fields
    const files = req.files as { [fieldname: string]: Express.Multer.File[] } | undefined;
    const aadharFrontUrl = files?.aadharFrontUrl?.[0]?.path || '';
    const aadharBackUrl = files?.aadharBackUrl?.[0]?.path || '';
    const panImageUrl = files?.panImageUrl?.[0]?.path || '';

    // Parse payment info if provided
    let parsedPaymentInfo: any;
    if (paymentInfo) {
      parsedPaymentInfo = typeof paymentInfo === 'string' ? JSON.parse(paymentInfo) : paymentInfo;
    }

    // Use vendor-chosen password to create/update vendor user account
    const vendorPassword = password.trim();
    let vendorUser = await User.findOne({
      $or: [{ email: validated.email }, { phone: validated.phone }],
    });
    if (vendorUser) {
      vendorUser.role = 'vendor';
      vendorUser.password = vendorPassword;
      vendorUser.name = vendorName;
      const serviceTypes = services.map((s: any) => s.serviceType);
      (vendorUser as any).vendorServices = serviceTypes;
      await vendorUser.save();
    } else {
      const serviceTypes = services.map((s: any) => s.serviceType);
      vendorUser = await User.create({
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
    for (const svc of services as any[]) {
      if (svc.serviceType !== 'film_trade' || !svc.packageId) continue;
      const pkg = await VendorPackage.findById(svc.packageId).lean();
      if (!pkg) continue;
      const days = computeDurationDays(pkg.duration, pkg.durationType as any);
      svc.subscriptionStart = approvalDate;
      svc.subscriptionEnd = addDays(approvalDate, days);
      svc.subscriptionStatus = 'active';
      svc.lastRenewedAt = approvalDate;
      svc.paymentHistory = [{
        transactionId: parsedPaymentInfo?.transactionId,
        amount: parsedPaymentInfo?.amount || svc.packagePrice || pkg.price,
        status: parsedPaymentInfo?.status === 'completed' ? 'completed' : 'pending',
        paymentMethod: parsedPaymentInfo?.paymentMethod,
        paidAt: parsedPaymentInfo?.paidAt || approvalDate,
        type: 'initial',
        packageId: pkg._id as any,
        packageName: pkg.name,
        durationDays: days,
        periodStart: approvalDate,
        periodEnd: addDays(approvalDate, days),
      }];
    }

    const doc = await VendorApplication.create({
      userId: req.user?._id || vendorUser._id,
      ...validated,
      aadharFrontUrl,
      aadharBackUrl,
      panImageUrl,
      selectedServices: services,
      paymentInfo: requiresPayment ? {
        amount: totalAmount,
        status: parsedPaymentInfo?.status || 'pending',
        transactionId: parsedPaymentInfo?.transactionId,
        paymentMethod: parsedPaymentInfo?.paymentMethod,
        paidAt: parsedPaymentInfo?.status === 'completed' ? new Date() : undefined,
      } : undefined,
      requiresPayment,
      totalAmount,
      // Auto-approved on registration — no admin confirmation needed
      status: 'approved',
      approvedAt: approvalDate,
      vendorUserId: vendorUser._id,
    });

    invalidateExpiredFilmTradeCache();

    // Build service name list for the approval email
    const serviceNames = services.map((s: any) => {
      if (s.serviceType === 'film_trade') return `Film Trade (${s.packageName})`;
      if (s.serviceType === 'events') return `Events (${s.platformFee}% platform fee)`;
      if (s.serviceType === 'movie_watch') return `Movie Watch (${s.platformFee}% platform fee)`;
      return s.serviceType;
    });

    const panelUrl = 'https://panel.moviemart.org';

    // Send approval email with credentials in background
    sendEmail({ to: email, ...emailTemplates.vendorApproved(vendorName, email, vendorPassword, serviceNames, panelUrl) })
      .catch((err: any) => console.error('Background approval email failed:', err));
    sendWhatsAppMessage({ phone, message: whatsappTemplates.vendorApproved(vendorName, email, vendorPassword, serviceNames, panelUrl) })
      .catch((err: any) => console.error('Background WhatsApp approval failed:', err));

    res.status(201).json({
      success: true,
      statusCode: 201,
      message: 'Vendor account created and approved successfully! You can now log in to your panel.',
      data: {
        ...doc.toObject(),
        tempCredentials: {
          email: validated.email,
          password: vendorPassword,
          panelUrl,
        },
      },
    });
  } catch (error) {
    next(error);
  }
};

export const listVendorApplications = async (req: userInterface, res: Response, next: NextFunction) => {
  try {
    const { status, userId, search } = req.query as { status?: string; userId?: string; search?: string };
    const filter: any = { isDeleted: false };
    if (status) filter.status = status;
    if (userId) filter.userId = userId;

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

    const items = await VendorApplication.find(filter)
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
  } catch (error) {
    next(error);
  }
};

export const getVendorApplicationById = async (req: userInterface, res: Response, next: NextFunction) => {
  try {
    const { id } = req.params;
    const item = await VendorApplication.findOne({ _id: id, isDeleted: false })
      .populate('selectedServices.packageId');
    if (!item) return next(new appError('Vendor application not found', 404));

    // If non-admin, only allow owner to view
    if (req.user?.role !== 'admin' && String(item.userId) !== String(req.user?._id)) {
      return next(new appError('You do not have permission to view this application', 403));
    }

    res.json({ success: true, statusCode: 200, message: 'Vendor application retrieved successfully', data: item });
  } catch (error) {
    next(error);
  }
};

export const decideVendorApplication = async (req: userInterface, res: Response, next: NextFunction) => {
  try {
    const { id } = req.params;
    const { decision, rejectionReason } = vendorDecisionValidation.parse(req.body);

    const item = await VendorApplication.findOne({ _id: id, isDeleted: false });
    if (!item) return next(new appError('Vendor application not found', 404));
    if (item.status !== 'pending') return next(new appError('Application already processed', 400));

    // Check payment for film_trade if required
    if (decision === 'approve' && item.requiresPayment) {
      if (!item.paymentInfo || item.paymentInfo.status !== 'completed') {
        return next(new appError('Payment not completed for this application', 400));
      }
    }

    if (decision === 'approve') {
      // Generate password and create vendor user
      const password = generatePassword();
      
      // Check if user already exists by email or phone
      let vendorUser = await User.findOne({ 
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
        if (vendorUser.email !== item.email) vendorUser.email = item.email;
        if (vendorUser.phone !== item.phone) vendorUser.phone = item.phone;
        vendorUser.name = item.vendorName;
        // Add vendor services to user
        const serviceTypes = item.selectedServices.map(s => s.serviceType);
        (vendorUser as any).vendorServices = serviceTypes;
        await vendorUser.save();
      } else {
        // Create new vendor user
        const serviceTypes = item.selectedServices.map(s => s.serviceType);
        vendorUser = await User.create({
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
      item.approvedBy = req.user?._id;
      item.vendorUserId = vendorUser._id as any;

      // Initialize film_trade subscription lifecycle based on selected package
      const approvalDate = new Date();
      for (const svc of item.selectedServices as any[]) {
        if (svc.serviceType !== 'film_trade' || !svc.packageId) continue;
        const pkg = await VendorPackage.findById(svc.packageId).lean();
        if (!pkg) continue;
        const days = computeDurationDays(pkg.duration, pkg.durationType as any);
        svc.subscriptionStart = approvalDate;
        svc.subscriptionEnd = addDays(approvalDate, days);
        svc.subscriptionStatus = 'active';
        svc.lastRenewedAt = approvalDate;
        svc.paymentHistory = Array.isArray(svc.paymentHistory) ? svc.paymentHistory : [];
        svc.paymentHistory.push({
          transactionId: item.paymentInfo?.transactionId,
          amount: item.paymentInfo?.amount || svc.packagePrice || pkg.price,
          status: item.paymentInfo?.status === 'completed' ? 'completed' : 'pending',
          paymentMethod: item.paymentInfo?.paymentMethod,
          paidAt: item.paymentInfo?.paidAt || approvalDate,
          type: 'initial',
          packageId: pkg._id as any,
          packageName: pkg.name,
          durationDays: days,
          periodStart: approvalDate,
          periodEnd: addDays(approvalDate, days),
        });
      }
      item.markModified('selectedServices');
      await item.save();
      invalidateExpiredFilmTradeCache();

      // Send approval email with credentials
      const serviceNames = item.selectedServices.map(s => {
        if (s.serviceType === 'film_trade') return `Film Trade (${s.packageName})`;
        if (s.serviceType === 'events') return `Events (${s.platformFee}% platform fee)`;
        if (s.serviceType === 'movie_watch') return `Movie Watch (${s.platformFee}% platform fee)`;
        return s.serviceType;
      });

      const panelUrl = 'https://panel.moviemart.org';
      
      // console.log("vendor password is ", password)

      try {
        const template = emailTemplates.vendorApproved(item.vendorName, item.email, password, serviceNames, panelUrl);
        await sendEmail({ to: item.email, ...template });
      } catch (emailErr) {
        console.error('Failed to send approval email:', emailErr);
      }

      // Send WhatsApp approval message with credentials
      try {
        const whatsappMessage = whatsappTemplates.vendorApproved(item.vendorName, item.email, password, serviceNames, panelUrl);
        await sendWhatsAppMessage({ phone: item.phone, message: whatsappMessage });
      } catch (whatsappErr) {
        console.error('Failed to send WhatsApp approval message:', whatsappErr);
      }

      res.json({ 
        success: true, 
        statusCode: 200, 
        message: 'Application approved. Credentials sent to vendor email.', 
        data: item 
      });
    } else {
      item.status = 'rejected';
      item.rejectionReason = rejectionReason || 'Not specified';
      await item.save();

      // Send rejection email
      try {
        const template = emailTemplates.vendorRejected(item.vendorName, item.rejectionReason);
        await sendEmail({ to: item.email, ...template });
      } catch (emailErr) {
        console.error('Failed to send rejection email:', emailErr);
      }

      // Send WhatsApp rejection message
      try {
        const whatsappMessage = whatsappTemplates.vendorRejected(item.vendorName, item.rejectionReason);
        await sendWhatsAppMessage({ phone: item.phone, message: whatsappMessage });
      } catch (whatsappErr) {
        console.error('Failed to send WhatsApp rejection message:', whatsappErr);
      }

      res.json({ success: true, statusCode: 200, message: 'Application rejected', data: item });
    }
  } catch (error) {
    next(error);
  }
};

export const deleteVendorApplication = async (req: userInterface, res: Response, next: NextFunction) => {
  try {
    const { id } = req.params;
    const item = await VendorApplication.findById(id);
    if (!item) return next(new appError('Vendor application not found', 404));

    // If vendor was approved, also delete the associated User account
    let userDeleted = false;
    if (item.status === 'approved' && item.vendorUserId) {
      const deletedUser = await User.findByIdAndDelete(item.vendorUserId);
      if (deletedUser) {
        userDeleted = true;
      }
    }

    // Soft delete the application
    item.isDeleted = true;
    await item.save();

    res.json({ 
      success: true, 
      statusCode: 200, 
      message: userDeleted 
        ? 'Application and vendor account deleted successfully' 
        : 'Application deleted successfully',
      data: { userDeleted }
    });
  } catch (error) {
    next(error);
  }
};

// ============ VENDOR BLOCK / UNBLOCK ============
// Admin toggles the block flag on the linked User account for a vendor application.
// When blocked:
//   • the vendor cannot log in (see loginController)
//   • all content owned by this vendor is hidden from public listings
//     (events, movies, watch-videos) via getBlockedVendorUserIds()
const resolveVendorUserId = async (app: any): Promise<string | null> => {
  if (app.vendorUserId) return String(app.vendorUserId);
  // Fallback: find the user by email/phone with role 'vendor'
  const fallback = await User.findOne({
    role: 'vendor',
    $or: [{ email: app.email }, { phone: app.phone }],
  }).select('_id');
  return fallback ? String(fallback._id) : null;
};

export const blockVendorApplication = async (req: userInterface, res: Response, next: NextFunction) => {
  try {
    const { id } = req.params;
    const { reason } = (req.body || {}) as { reason?: string };

    const app = await VendorApplication.findOne({ _id: id, isDeleted: false });
    if (!app) return next(new appError('Vendor application not found', 404));
    if (app.status !== 'approved') {
      return next(new appError('Only approved vendors can be blocked', 400));
    }

    const vendorUserId = await resolveVendorUserId(app);
    if (!vendorUserId) return next(new appError('Linked vendor account not found', 404));

    const updated = await User.findByIdAndUpdate(
      vendorUserId,
      {
        $set: {
          isBlocked: true,
          blockedAt: new Date(),
          blockedReason: reason?.trim() || '',
        },
      },
      { new: true, select: '_id name email phone role isBlocked blockedAt blockedReason' }
    );
    if (!updated) return next(new appError('Linked vendor account not found', 404));

    invalidateBlockedVendorCache();

    res.json({
      success: true,
      statusCode: 200,
      message: 'Vendor blocked successfully',
      data: { application: app, vendorUser: updated },
    });
  } catch (error) {
    next(error);
  }
};

export const unblockVendorApplication = async (req: userInterface, res: Response, next: NextFunction) => {
  try {
    const { id } = req.params;

    const app = await VendorApplication.findOne({ _id: id, isDeleted: false });
    if (!app) return next(new appError('Vendor application not found', 404));

    const vendorUserId = await resolveVendorUserId(app);
    if (!vendorUserId) return next(new appError('Linked vendor account not found', 404));

    const updated = await User.findByIdAndUpdate(
      vendorUserId,
      {
        $set: {
          isBlocked: false,
          blockedReason: '',
        },
        $unset: { blockedAt: 1 },
      },
      { new: true, select: '_id name email phone role isBlocked blockedAt blockedReason' }
    );
    if (!updated) return next(new appError('Linked vendor account not found', 404));

    invalidateBlockedVendorCache();

    res.json({
      success: true,
      statusCode: 200,
      message: 'Vendor unblocked successfully',
      data: { application: app, vendorUser: updated },
    });
  } catch (error) {
    next(error);
  }
};
