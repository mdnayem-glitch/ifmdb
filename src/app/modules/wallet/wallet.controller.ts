import { Request, Response } from 'express';
import httpStatus from 'http-status';
import mongoose from 'mongoose';
import { catchAsync } from '../../utils/catchAsync';
import { sendResponse } from '../../utils/sendResponse';
import { userInterface } from '../../middlewares/userInterface';
import { Wallet, WalletTransaction, WithdrawalRequest } from './wallet.model';
import { PlatformSettings } from '../vendor/platformSettings.model';
import razorpayRouteService from '../../services/razorpayRouteService';

// ==================== WALLET CONTROLLERS ====================

// Get or Create Wallet for User
const getOrCreateWallet = async (userId: string, userType: 'vendor' | 'admin') => {
  let wallet = await Wallet.findOne({ userId });
  
  if (!wallet) {
    wallet = await Wallet.create({
      userId,
      userType,
      balance: 0,
      pendingBalance: 0,
      totalEarnings: 0,
      totalWithdrawn: 0
    });
  }
  
  return wallet;
};

// Get My Wallet
const getMyWallet = catchAsync(async (req: Request, res: Response) => {
  const user = (req as userInterface).user;
  
  if (!user) {
    return sendResponse(res, {
      statusCode: httpStatus.UNAUTHORIZED,
      success: false,
      message: 'Unauthorized',
      data: null,
    });
  }

  const wallet = await getOrCreateWallet(user._id, user.role as 'vendor' | 'admin');

  return sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: 'Wallet retrieved successfully',
    data: wallet,
  });
});

// Get Wallet Dashboard Stats (Daily, Weekly, Monthly, Yearly)
const getWalletStats = catchAsync(async (req: Request, res: Response) => {
  const user = (req as userInterface).user;
  
  if (!user) {
    return sendResponse(res, {
      statusCode: httpStatus.UNAUTHORIZED,
      success: false,
      message: 'Unauthorized',
      data: null,
    });
  }

  const wallet = await getOrCreateWallet(user._id, user.role as 'vendor' | 'admin');

  // Self-correct totalWithdrawn from actual completed withdrawal records
  // This fixes any corruption from past double-counting bugs
  if (wallet.razorpayLinkedAccountId) {
    const actualWithdrawnAgg = await WithdrawalRequest.aggregate([
      {
        $match: {
          userId: new mongoose.Types.ObjectId(user._id),
          status: 'completed',
        }
      },
      { $group: { _id: null, total: { $sum: '$amount' } } }
    ]);
    const actualWithdrawn = actualWithdrawnAgg[0]?.total || 0;
    if (wallet.totalWithdrawn !== actualWithdrawn) {
      console.log(`Correcting totalWithdrawn for user ${user._id}: ${wallet.totalWithdrawn} -> ${actualWithdrawn}`);
      wallet.totalWithdrawn = actualWithdrawn;
      await wallet.save();
    }
  }

  // Sync Razorpay Route account status if vendor has a linked account but not yet activated in DB
  if (
    wallet.razorpayLinkedAccountId &&
    wallet.razorpayAccountStatus !== 'activated' &&
    wallet.razorpayAccountStatus !== 'suspended' &&
    razorpayRouteService.isRouteConfigured()
  ) {
    try {
      const fetchResult = await razorpayRouteService.fetchLinkedAccount(wallet.razorpayLinkedAccountId);
      if (fetchResult.success && fetchResult.data) {
        const liveStatus = fetchResult.data.status;
        if (liveStatus === 'activated') {
          wallet.razorpayAccountStatus = 'activated';
          await wallet.save();
        } else if (liveStatus === 'suspended') {
          wallet.razorpayAccountStatus = 'suspended';
          await wallet.save();
        }
      }
    } catch (err: any) {
      // Non-critical - continue with existing status
    }
  }

  const now = new Date();
  const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const startOfWeek = new Date(now);
  startOfWeek.setDate(startOfWeek.getDate() - startOfWeek.getDay());
  startOfWeek.setHours(0, 0, 0, 0);
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
  const startOfYear = new Date(now.getFullYear(), 0, 1);

  const userObjectId = new mongoose.Types.ObjectId(user._id);

  // Consolidate 8 sequential queries into 3 parallel queries
  const [txFacetResult, recentTransactions, pendingWithdrawalAgg] = await Promise.all([
    WalletTransaction.aggregate([
      {
        $match: {
          userId: userObjectId,
          type: { $in: ['credit', 'pending_credit', 'pending_to_available'] },
          status: 'completed',
        },
      },
      {
        $facet: {
          periods: [
            {
              $group: {
                _id: null,
                daily: {
                  $sum: { $cond: [{ $gte: ['$createdAt', startOfDay] }, '$netAmount', 0] },
                },
                weekly: {
                  $sum: { $cond: [{ $gte: ['$createdAt', startOfWeek] }, '$netAmount', 0] },
                },
                monthly: {
                  $sum: { $cond: [{ $gte: ['$createdAt', startOfMonth] }, '$netAmount', 0] },
                },
                yearly: {
                  $sum: { $cond: [{ $gte: ['$createdAt', startOfYear] }, '$netAmount', 0] },
                },
              },
            },
          ],
          byService: [
            {
              $group: {
                _id: '$serviceType',
                total: { $sum: '$netAmount' },
                count: { $sum: 1 },
              },
            },
          ],
        },
      },
    ]),
    WalletTransaction.find({ userId: user._id })
      .sort({ createdAt: -1 })
      .limit(10)
      .lean({ defaults: true }),
    WithdrawalRequest.aggregate([
      {
        $match: {
          userId: userObjectId,
          status: { $in: ['pending', 'processing'] },
        },
      },
      { $group: { _id: null, count: { $sum: 1 }, total: { $sum: '$amount' } } },
    ]),
  ]);

  const periods = txFacetResult[0]?.periods?.[0] || {};
  const earningsByService: any[] = txFacetResult[0]?.byService || [];
  const pendingWithdrawals = pendingWithdrawalAgg[0]?.count || 0;
  const pendingWithdrawalAmount = pendingWithdrawalAgg[0]?.total || 0;

  return sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: 'Wallet stats retrieved successfully',
    data: {
      wallet,
      earnings: {
        daily: periods.daily || 0,
        weekly: periods.weekly || 0,
        monthly: periods.monthly || 0,
        yearly: periods.yearly || 0,
      },
      earningsByService: earningsByService.reduce((acc: any, item: any) => {
        acc[item._id || 'other'] = { total: item.total, count: item.count };
        return acc;
      }, {}),
      recentTransactions,
      pendingWithdrawals,
      pendingWithdrawalAmount,
    },
  });
});

// Get Wallet Transactions with Pagination
const getWalletTransactions = catchAsync(async (req: Request, res: Response) => {
  const user = (req as userInterface).user;
  const {
    page = 1,
    limit = 20,
    type,
    status,
    serviceType,
    startDate,
    endDate,
    sortBy = 'createdAt',
    sortOrder = 'desc'
  } = req.query;

  if (!user) {
    return sendResponse(res, {
      statusCode: httpStatus.UNAUTHORIZED,
      success: false,
      message: 'Unauthorized',
      data: null,
    });
  }

  const query: any = { userId: user._id };
  
  if (type) query.type = type;
  if (status) query.status = status;
  if (serviceType) query.serviceType = serviceType;
  
  if (startDate || endDate) {
    query.createdAt = {};
    if (startDate) query.createdAt.$gte = new Date(startDate as string);
    if (endDate) query.createdAt.$lte = new Date(endDate as string);
  }

  const sortOptions: any = {};
  sortOptions[sortBy as string] = sortOrder === 'desc' ? -1 : 1;

  const skip = (Number(page) - 1) * Number(limit);

  const [transactions, total] = await Promise.all([
    WalletTransaction.find(query)
      .sort(sortOptions)
      .skip(skip)
      .limit(Number(limit)),
    WalletTransaction.countDocuments(query)
  ]);

  return sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: 'Transactions retrieved successfully',
    data: transactions,
    meta: {
      page: Number(page),
      limit: Number(limit),
      total,
      totalPages: Math.ceil(total / Number(limit))
    }
  });
});

// Update Bank Details & Create/Update Razorpay Linked Account for Route
const updateBankDetails = catchAsync(async (req: Request, res: Response) => {
  const user = (req as userInterface).user;
  const { accountHolderName, accountNumber, ifscCode, bankName, branchName, upiId } = req.body;

  if (!user) {
    return sendResponse(res, {
      statusCode: httpStatus.UNAUTHORIZED,
      success: false,
      message: 'Unauthorized',
      data: null,
    });
  }

  let wallet = await getOrCreateWallet(user._id, user.role as 'vendor' | 'admin');

  // Update bank details
  wallet.bankDetails = {
    accountHolderName,
    accountNumber,
    ifscCode,
    bankName,
    branchName: branchName || '',
    upiId: upiId || ''
  };
  await wallet.save();

  // Create Razorpay Linked Account for Route (only for vendors)
  if (user.role === 'vendor' && razorpayRouteService.isRouteConfigured()) {
    try {
      if (!wallet.razorpayLinkedAccountId || wallet.razorpayAccountStatus === 'failed' || wallet.razorpayAccountStatus === 'created') {
        // ===== RAZORPAY ROUTE SETUP (handles fresh + retry flows) =====
        let accountId = wallet.razorpayLinkedAccountId;
        const vendorName = accountHolderName || user.name || 'Vendor';
        const vendorPhone = user.phone || '9999999999';

        // Step 1: Create Linked Account (skip if already exists)
        if (accountId && wallet.razorpayAccountStatus === 'failed') {
          // Delete and recreate on hard failure
          console.log(`Step 1 - Deleting failed linked account: ${accountId}`);
          await razorpayRouteService.deleteLinkedAccount(accountId);
          accountId = '';
          wallet.razorpayLinkedAccountId = '';
          wallet.razorpayProductId = '';
          await wallet.save();
        }

        if (!accountId) {
          const referenceId = razorpayRouteService.generateVendorReferenceId(
            (user._id as mongoose.Types.ObjectId).toString()
          );

          const result = await razorpayRouteService.createLinkedAccount({
            email: user.email,
            phone: vendorPhone,
            legalBusinessName: vendorName,
            contactName: vendorName,
            businessType: 'individual',
            referenceId,
          });

          if (result.success && result.accountId) {
            accountId = result.accountId;
            wallet.razorpayLinkedAccountId = accountId;
            wallet.razorpayAccountStatus = 'created';
            await wallet.save();
            console.log(`Step 1 OK - Linked Account created: ${accountId}`);
          } else {
            console.error('Step 1 FAILED - Create linked account:', result.message);
            wallet.razorpayAccountStatus = 'failed';
            await wallet.save();
          }
        } else {
          console.log(`Step 1 SKIP - Linked Account already exists: ${accountId}`);
        }

        if (accountId) {
          await new Promise(resolve => setTimeout(resolve, 1000));

          // Step 2: Create or Update Stakeholder
          const stakeholdersResult = await razorpayRouteService.fetchStakeholders(accountId);
          const existingStakeholders = stakeholdersResult.data?.items || [];

          if (existingStakeholders.length > 0) {
            // Stakeholder exists - update it (fixes needs_clarification name issues)
            const stakeholderId = existingStakeholders[0].id;
            const updateStakeholderResult = await razorpayRouteService.updateStakeholder(
              accountId,
              stakeholderId,
              { name: vendorName, email: user.email, phone: vendorPhone }
            );
            if (updateStakeholderResult.success) {
              console.log(`Step 2 OK - Stakeholder updated: ${stakeholderId}`);
            } else {
              console.log(`Step 2 WARN - Stakeholder update: ${updateStakeholderResult.message}`);
            }
          } else {
            // Create fresh stakeholder
            const stakeholderResult = await razorpayRouteService.createStakeholder(accountId, {
              name: vendorName,
              email: user.email,
              phone: vendorPhone,
            });
            if (stakeholderResult.success) {
              console.log(`Step 2 OK - Stakeholder created`);
            } else {
              console.log(`Step 2 WARN - Stakeholder creation: ${stakeholderResult.message} (continuing...)`);
            }
          }

          await new Promise(resolve => setTimeout(resolve, 1000));

          // Step 3: Request Product Configuration (skip if already exists)
          let productId = wallet.razorpayProductId;
          if (!productId) {
            const productResult = await razorpayRouteService.requestProductConfiguration(accountId);
            if (productResult.success && productResult.data?.id) {
              productId = productResult.data.id;
              wallet.razorpayProductId = productId;
              await wallet.save();
              console.log(`Step 3 OK - Product config requested: ${productId}`);
            } else {
              console.error('Step 3 FAILED - Product config:', productResult.message);
            }
          } else {
            console.log(`Step 3 SKIP - Product config already exists: ${productId}`);
          }

          await new Promise(resolve => setTimeout(resolve, 1000));

          // Step 4: Update Product Configuration with bank details to trigger activation
          if (productId) {
            const updateResult = await razorpayRouteService.updateProductConfiguration(
              accountId,
              productId,
              {
                accountNumber,
                ifscCode,
                beneficiaryName: accountHolderName,
              }
            );

            if (updateResult.success) {
              const activationStatus = updateResult.data?.activation_status;
              console.log(`Step 4 OK - Product config updated, activation_status: ${activationStatus}`);

              if (activationStatus === 'activated') {
                wallet.razorpayAccountStatus = 'activated';
                console.log(`Account activated successfully`);
              } else {
                if (updateResult.data?.requirements?.length > 0) {
                  console.log('Product Config Requirements:', JSON.stringify(updateResult.data.requirements, null, 2));
                }

                // Wait and re-fetch account to confirm status
                await new Promise(resolve => setTimeout(resolve, 2000));
                const accountCheck = await razorpayRouteService.fetchLinkedAccount(accountId);
                if (accountCheck.success && accountCheck.data) {
                  const liveStatus = accountCheck.data.status;
                  console.log(`Account status from Razorpay: ${liveStatus}`);
                  wallet.razorpayAccountStatus = liveStatus === 'activated' ? 'activated' : 'created';
                  if (liveStatus === 'activated') {
                    console.log(`Account confirmed activated`);
                  }
                }
              }
            } else {
              console.error('Step 4 FAILED - Update product config:', updateResult.message);
            }
          }

          await wallet.save();
        }
      } else {
        // Account already active - just update bank details via product config
        if (wallet.razorpayProductId) {
          const updateResult = await razorpayRouteService.updateProductConfiguration(
            wallet.razorpayLinkedAccountId,
            wallet.razorpayProductId,
            {
              accountNumber,
              ifscCode,
              beneficiaryName: accountHolderName,
            }
          );
          if (updateResult.success) {
            console.log('Bank details updated on existing Route account');
          }
        }
      }
    } catch (routeError: any) {
      console.error('Razorpay Route setup error:', routeError.message);
      // Don't fail the bank details update even if Route setup fails
    }
  }

  // Refresh wallet data
  wallet = await Wallet.findById(wallet._id) as any;

  let responseMessage = 'Bank details updated successfully';
  if (wallet?.razorpayLinkedAccountId && wallet?.razorpayAccountStatus === 'activated') {
    responseMessage = 'Bank details updated and Razorpay Route account configured successfully';
  } else if (wallet?.razorpayAccountStatus === 'failed') {
    responseMessage = 'Bank details saved, but Razorpay Route account setup failed. Please try updating bank details again.';
  } else if (wallet?.razorpayAccountStatus === 'created') {
    responseMessage = 'Bank details updated and Razorpay Route account created (pending activation)';
  }

  return sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: responseMessage,
    data: wallet,
  });
});

// Delete/Clear Bank Details
const deleteBankDetails = catchAsync(async (req: Request, res: Response) => {
  const user = (req as userInterface).user;

  if (!user) {
    return sendResponse(res, {
      statusCode: httpStatus.UNAUTHORIZED,
      success: false,
      message: 'Unauthorized',
      data: null,
    });
  }

  const wallet = await Wallet.findOne({ userId: user._id });

  if (!wallet) {
    return sendResponse(res, {
      statusCode: httpStatus.NOT_FOUND,
      success: false,
      message: 'Wallet not found',
      data: null,
    });
  }

  // Delete linked account on Razorpay if exists
  if (wallet.razorpayLinkedAccountId) {
    try {
      await razorpayRouteService.deleteLinkedAccount(wallet.razorpayLinkedAccountId);
      console.log(`Razorpay linked account ${wallet.razorpayLinkedAccountId} suspended/deleted`);
    } catch (err: any) {
      console.error('Failed to delete Razorpay linked account:', err.message);
    }
  }

  // Clear bank details and Route fields
  wallet.bankDetails = {
    accountHolderName: '',
    accountNumber: '',
    ifscCode: '',
    bankName: '',
    branchName: '',
    upiId: '',
  } as any;
  wallet.razorpayLinkedAccountId = undefined as any;
  wallet.razorpayAccountStatus = undefined as any;
  wallet.razorpayProductId = undefined as any;
  await wallet.save();

  return sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: 'Bank details deleted successfully',
    data: wallet,
  });
});

// ==================== WITHDRAWAL CONTROLLERS ====================

// Request Withdrawal
// For Route vendors: Only event earnings need withdrawal (watch movie auto-settles)
// For non-Route vendors: All earnings need manual withdrawal
const requestWithdrawal = catchAsync(async (req: Request, res: Response) => {
  const user = (req as userInterface).user;
  const { amount } = req.body;

  if (!user) {
    return sendResponse(res, {
      statusCode: httpStatus.UNAUTHORIZED,
      success: false,
      message: 'Unauthorized',
      data: null,
    });
  }

  const wallet = await Wallet.findOne({ userId: user._id });
  
  if (!wallet) {
    return sendResponse(res, {
      statusCode: httpStatus.NOT_FOUND,
      success: false,
      message: 'Wallet not found',
      data: null,
    });
  }

  // Check if bank details are complete
  if (!wallet.bankDetails?.accountNumber || !wallet.bankDetails?.ifscCode) {
    return sendResponse(res, {
      statusCode: httpStatus.BAD_REQUEST,
      success: false,
      message: 'Please add your bank details before requesting withdrawal',
      data: null,
    });
  }

  const isRouteVendor = !!wallet.razorpayLinkedAccountId;

  // For Route vendors: check available event earnings (from transaction history minus withdrawn & pending)
  // For non-Route vendors: check wallet.balance as usual
  let availableForWithdrawal = wallet.balance;
  if (isRouteVendor) {
    const [eventEarningsAgg, pendingWithdrawalsAgg] = await Promise.all([
      WalletTransaction.aggregate([
        {
          $match: {
            userId: new mongoose.Types.ObjectId(user._id as string),
            serviceType: 'events',
            type: { $in: ['credit', 'pending_credit'] },
            status: 'completed',
          }
        },
        { $group: { _id: null, total: { $sum: '$netAmount' } } }
      ]),
      WithdrawalRequest.aggregate([
        {
          $match: {
            userId: new mongoose.Types.ObjectId(user._id as string),
            status: { $in: ['pending', 'processing'] },
            isRouteWithdrawal: true,
          }
        },
        { $group: { _id: null, total: { $sum: '$amount' } } }
      ]),
    ]);
    const totalEventEarnings = eventEarningsAgg[0]?.total || 0;
    const pendingAmount = pendingWithdrawalsAgg[0]?.total || 0;
    availableForWithdrawal = Math.max(0, totalEventEarnings - wallet.totalWithdrawn - pendingAmount);
  }

  // Check available balance
  if (availableForWithdrawal < amount) {
    return sendResponse(res, {
      statusCode: httpStatus.BAD_REQUEST,
      success: false,
      message: `Insufficient balance. Available: ₹${availableForWithdrawal.toFixed(2)}`,
      data: null,
    });
  }

  // Minimum withdrawal check
  if (amount < 100) {
    return sendResponse(res, {
      statusCode: httpStatus.BAD_REQUEST,
      success: false,
      message: 'Minimum withdrawal amount is ₹100',
      data: null,
    });
  }

  // Check for pending withdrawals
  const pendingWithdrawal = await WithdrawalRequest.findOne({
    userId: user._id,
    status: { $in: ['pending', 'processing'] }
  });

  if (pendingWithdrawal) {
    return sendResponse(res, {
      statusCode: httpStatus.BAD_REQUEST,
      success: false,
      message: 'You already have a pending withdrawal request',
      data: null,
    });
  }

  // For Route vendors: Find held event transfer IDs to release on admin approval
  let heldTransferIds: string[] = [];
  if (isRouteVendor) {
    const heldEventTransactions = await WalletTransaction.find({
      userId: user._id,
      serviceType: 'events',
      status: 'completed',
      razorpayTransferId: { $exists: true, $ne: '' },
      type: { $in: ['pending_credit', 'credit'] },
    }).sort({ createdAt: -1 });

    heldTransferIds = heldEventTransactions
      .filter(t => t.razorpayTransferId)
      .map(t => t.razorpayTransferId as string);
  }

  // Create withdrawal request
  const withdrawalRequest = await WithdrawalRequest.create({
    walletId: wallet._id,
    userId: user._id,
    amount,
    bankDetails: wallet.bankDetails,
    status: 'pending',
    isRouteWithdrawal: isRouteVendor,
    razorpayTransferIds: heldTransferIds,
  });

  // Non-Route vendors: deduct from wallet balance immediately
  // Route vendors: don't deduct anything here — money is held on Razorpay,
  // totalWithdrawn is updated when admin approves in processWithdrawal
  if (!isRouteVendor) {
    wallet.balance -= amount;
    await wallet.save();
  }

  // Create transaction record
  await WalletTransaction.create({
    walletId: wallet._id,
    userId: user._id,
    type: 'debit',
    amount,
    platformFee: 0,
    netAmount: amount,
    description: isRouteVendor
      ? `Event earnings withdrawal request #${withdrawalRequest._id} (Route)`
      : `Withdrawal request #${withdrawalRequest._id}`,
    referenceType: 'withdrawal',
    referenceId: withdrawalRequest._id,
    status: 'pending'
  });

  return sendResponse(res, {
    statusCode: httpStatus.CREATED,
    success: true,
    message: isRouteVendor
      ? 'Event earnings withdrawal request submitted. Admin will review and release funds to your bank account.'
      : 'Withdrawal request submitted. It will be processed by admin.',
    data: withdrawalRequest,
  });
});

// Get My Withdrawal History
const getMyWithdrawals = catchAsync(async (req: Request, res: Response) => {
  const user = (req as userInterface).user;
  const { page = 1, limit = 20, status } = req.query;

  if (!user) {
    return sendResponse(res, {
      statusCode: httpStatus.UNAUTHORIZED,
      success: false,
      message: 'Unauthorized',
      data: null,
    });
  }

  const query: any = { userId: user._id };
  if (status) query.status = status;

  const skip = (Number(page) - 1) * Number(limit);

  const [withdrawals, total] = await Promise.all([
    WithdrawalRequest.find(query)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(Number(limit)),
    WithdrawalRequest.countDocuments(query)
  ]);

  return sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: 'Withdrawals retrieved successfully',
    data: withdrawals,
    meta: {
      page: Number(page),
      limit: Number(limit),
      total,
      totalPages: Math.ceil(total / Number(limit))
    }
  });
});

// Cancel Withdrawal Request
const cancelWithdrawal = catchAsync(async (req: Request, res: Response) => {
  const user = (req as userInterface).user;
  const { id } = req.params;

  if (!user) {
    return sendResponse(res, {
      statusCode: httpStatus.UNAUTHORIZED,
      success: false,
      message: 'Unauthorized',
      data: null,
    });
  }

  const withdrawal = await WithdrawalRequest.findOne({
    _id: id,
    userId: user._id,
    status: 'pending'
  });

  if (!withdrawal) {
    return sendResponse(res, {
      statusCode: httpStatus.NOT_FOUND,
      success: false,
      message: 'Withdrawal request not found or cannot be cancelled',
      data: null,
    });
  }

  // Refund to wallet
  const wallet = await Wallet.findById(withdrawal.walletId);
  if (wallet) {
    wallet.balance += withdrawal.amount;
    await wallet.save();
  }

  // Update withdrawal status
  withdrawal.status = 'cancelled';
  await withdrawal.save();

  // Update transaction
  await WalletTransaction.findOneAndUpdate(
    { referenceId: withdrawal._id, referenceType: 'withdrawal' },
    { status: 'cancelled' }
  );

  return sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: 'Withdrawal request cancelled successfully',
    data: withdrawal,
  });
});

// ==================== ADMIN CONTROLLERS ====================

// Get All Wallets (Admin)
const getAllWallets = catchAsync(async (req: Request, res: Response) => {
  const { page = 1, limit = 20, userType, search } = req.query;

  const query: any = {};
  if (userType) query.userType = userType;

  const skip = (Number(page) - 1) * Number(limit);

  const [wallets, total] = await Promise.all([
    Wallet.find(query)
      .populate('userId', 'name email phone')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(Number(limit)),
    Wallet.countDocuments(query)
  ]);

  return sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: 'Wallets retrieved successfully',
    data: wallets,
    meta: {
      page: Number(page),
      limit: Number(limit),
      total,
      totalPages: Math.ceil(total / Number(limit))
    }
  });
});

// Get All Withdrawal Requests (Admin)
const getAllWithdrawals = catchAsync(async (req: Request, res: Response) => {
  const { page = 1, limit = 20, status } = req.query;

  const query: any = {};
  if (status) query.status = status;

  const skip = (Number(page) - 1) * Number(limit);

  const [withdrawals, total] = await Promise.all([
    WithdrawalRequest.find(query)
      .populate('userId', 'name email phone')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(Number(limit)),
    WithdrawalRequest.countDocuments(query)
  ]);

  return sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: 'Withdrawals retrieved successfully',
    data: withdrawals,
    meta: {
      page: Number(page),
      limit: Number(limit),
      total,
      totalPages: Math.ceil(total / Number(limit))
    }
  });
});

// Process Withdrawal (Admin)
// For Route vendors with event earnings: releases held transfers via Razorpay Route
// For non-Route vendors: admin manually processes the payout
const processWithdrawal = catchAsync(async (req: Request, res: Response) => {
  const { id } = req.params;
  const { status, gatewayTransactionId, adminNotes, failureReason } = req.body;

  const withdrawal = await WithdrawalRequest.findById(id);

  if (!withdrawal) {
    return sendResponse(res, {
      statusCode: httpStatus.NOT_FOUND,
      success: false,
      message: 'Withdrawal request not found',
      data: null,
    });
  }

  if (withdrawal.status !== 'pending' && withdrawal.status !== 'processing') {
    return sendResponse(res, {
      statusCode: httpStatus.BAD_REQUEST,
      success: false,
      message: 'Withdrawal request cannot be processed',
      data: null,
    });
  }

  withdrawal.status = status;
  if (gatewayTransactionId) withdrawal.gatewayTransactionId = gatewayTransactionId;
  if (adminNotes) withdrawal.adminNotes = adminNotes;
  if (failureReason) withdrawal.failureReason = failureReason;
  
  if (status === 'completed') {
    withdrawal.processedAt = new Date();
    
    // For Route vendors: Release held event transfers so Razorpay settles to vendor's bank
    const withdrawalData = withdrawal as any;
    if (withdrawalData.isRouteWithdrawal) {
      const releaseResults: { transferId: string; success: boolean; message: string }[] = [];

      // Get transfer IDs: use stored ones if available, otherwise fresh lookup from DB
      let transferIdsToRelease: string[] = (withdrawalData.razorpayTransferIds || []).filter((id: string) => !!id);

      if (transferIdsToRelease.length === 0) {
        // Fallback 1: fresh DB lookup for event transactions with razorpayTransferId
        console.log(`Withdrawal ${withdrawal._id} has empty razorpayTransferIds — doing fresh DB lookup for vendor ${withdrawal.userId}`);
        const freshEventTxns = await WalletTransaction.find({
          userId: withdrawal.userId,
          serviceType: 'events',
          status: 'completed',
          razorpayTransferId: { $exists: true, $ne: '' },
          type: { $in: ['pending_credit', 'credit'] },
        });
        transferIdsToRelease = freshEventTxns
          .filter(t => t.razorpayTransferId)
          .map(t => t.razorpayTransferId as string);
        console.log(`DB fallback found ${transferIdsToRelease.length} event transfer IDs: ${transferIdsToRelease.join(', ')}`);
      }

      if (transferIdsToRelease.length === 0) {
        // Fallback 2: fetch ALL on-hold transfers directly from Razorpay by linked account
        const vendorWallet = await Wallet.findById(withdrawal.walletId);
        if (vendorWallet?.razorpayLinkedAccountId) {
          console.log(`DB fallback found nothing — fetching on-hold transfers from Razorpay for account ${vendorWallet.razorpayLinkedAccountId}`);
          const razorpayResult = await razorpayRouteService.fetchTransfersByRecipient(vendorWallet.razorpayLinkedAccountId, 100);
          if (razorpayResult.success && razorpayResult.data?.items?.length > 0) {
            // Only release transfers that are currently on_hold
            const onHoldTransfers = razorpayResult.data.items.filter((t: any) => t.on_hold === true || t.settlement_status === 'on_hold');
            transferIdsToRelease = onHoldTransfers.map((t: any) => t.id as string);
            console.log(`Razorpay fallback found ${transferIdsToRelease.length} on-hold transfers: ${transferIdsToRelease.join(', ')}`);
          } else {
            console.log(`Razorpay fallback: no transfers found. Result: ${razorpayResult.message}`);
          }
        }
      }

      // Update the withdrawal record with found IDs for future reference
      if (transferIdsToRelease.length > 0) {
        withdrawalData.razorpayTransferIds = transferIdsToRelease;
      }

      console.log(`Processing Route withdrawal ${withdrawal._id}: releasing ${transferIdsToRelease.length} transfers`);

      if (transferIdsToRelease.length === 0) {
        console.warn(`No transfer IDs found for Route withdrawal ${withdrawal._id}. Vendor: ${withdrawal.userId}. No Razorpay holds to release.`);
        withdrawal.adminNotes = (withdrawal.adminNotes ? withdrawal.adminNotes + ' | ' : '') + 'WARNING: No Razorpay transfer IDs found to release. Check vendor event transactions.';
      }

      for (const transferId of transferIdsToRelease) {
        try {
          console.log(`Releasing hold on transfer ${transferId}...`);
          const result = await razorpayRouteService.modifySettlementHold(transferId, false);
          releaseResults.push({
            transferId,
            success: result.success,
            message: result.message,
          });
          if (result.success) {
            console.log(`Route transfer ${transferId} hold released. Settlement status: ${result.data?.settlement_status}, on_hold: ${result.data?.on_hold}`);
          } else {
            console.error(`Failed to release Route transfer ${transferId}: ${result.message}`, result.data);
          }
        } catch (err: any) {
          console.error(`Error releasing Route transfer ${transferId}:`, err.message);
          releaseResults.push({
            transferId,
            success: false,
            message: err.message,
          });
        }
      }

      // Store release results in admin notes for tracking
      if (releaseResults.length > 0) {
        const existingNotes = withdrawal.adminNotes || '';
        const releaseInfo = releaseResults.map(r => `${r.transferId}: ${r.success ? 'Released' : 'Failed - ' + r.message}`).join('; ');
        withdrawal.adminNotes = existingNotes ? `${existingNotes} | Route releases: ${releaseInfo}` : `Route releases: ${releaseInfo}`;
      }
    }

    // Update wallet total withdrawn
    const wallet = await Wallet.findById(withdrawal.walletId);
    if (wallet) {
      wallet.totalWithdrawn += withdrawal.amount;
      await wallet.save();
    }

    // Update transaction status
    await WalletTransaction.findOneAndUpdate(
      { referenceId: withdrawal._id, referenceType: 'withdrawal' },
      { status: 'completed' }
    );
  } else if (status === 'failed') {
    // Refund to wallet (only for non-Route vendors who had balance deducted)
    const withdrawalData = withdrawal as any;
    if (!withdrawalData.isRouteWithdrawal) {
      const wallet = await Wallet.findById(withdrawal.walletId);
      if (wallet) {
        wallet.balance += withdrawal.amount;
        await wallet.save();
      }
    }

    // Update transaction status
    await WalletTransaction.findOneAndUpdate(
      { referenceId: withdrawal._id, referenceType: 'withdrawal' },
      { status: 'failed' }
    );
  }

  await withdrawal.save();

  return sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: status === 'completed' 
      ? (withdrawal as any).isRouteWithdrawal 
        ? 'Withdrawal approved. Route transfer holds released - funds will settle to vendor\'s bank account.'
        : 'Withdrawal request processed successfully'
      : 'Withdrawal request updated',
    data: withdrawal,
  });
});

// Get Admin Wallet Stats
const getAdminWalletStats = catchAsync(async (req: Request, res: Response) => {
  const now = new Date();
  const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);

  // Consolidate platform fee + withdrawal aggregations into 3 parallel queries
  const [txFacetResult, withdrawalAgg, totalVendors] = await Promise.all([
    WalletTransaction.aggregate([
      { $match: { type: 'platform_fee', status: 'completed' } },
      {
        $facet: {
          totals: [
            {
              $group: {
                _id: null,
                total: { $sum: '$amount' },
                daily: {
                  $sum: { $cond: [{ $gte: ['$createdAt', startOfDay] }, '$amount', 0] },
                },
                monthly: {
                  $sum: { $cond: [{ $gte: ['$createdAt', startOfMonth] }, '$amount', 0] },
                },
              },
            },
          ],
          byService: [
            {
              $group: {
                _id: '$serviceType',
                total: { $sum: '$amount' },
                count: { $sum: 1 },
              },
            },
          ],
        },
      },
    ]),
    WithdrawalRequest.aggregate([
      { $match: { status: { $in: ['completed', 'pending'] } } },
      {
        $group: {
          _id: null,
          totalVendorPayouts: {
            $sum: { $cond: [{ $eq: ['$status', 'completed'] }, '$amount', 0] },
          },
          pendingWithdrawals: {
            $sum: { $cond: [{ $eq: ['$status', 'pending'] }, 1, 0] },
          },
        },
      },
    ]),
    Wallet.countDocuments({ userType: 'vendor' }),
  ]);

  const totals = txFacetResult[0]?.totals?.[0] || {};
  const platformFeeByService: any[] = txFacetResult[0]?.byService || [];
  const w = withdrawalAgg[0] || {};

  return sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: 'Admin wallet stats retrieved successfully',
    data: {
      totalPlatformEarnings: totals.total || 0,
      dailyPlatformEarnings: totals.daily || 0,
      monthlyPlatformEarnings: totals.monthly || 0,
      totalVendorPayouts: w.totalVendorPayouts || 0,
      pendingWithdrawals: w.pendingWithdrawals || 0,
      totalVendors,
      platformFeeByService: platformFeeByService.reduce((acc: any, item: any) => {
        acc[item._id || 'other'] = { total: item.total, count: item.count };
        return acc;
      }, {}),
    },
  });
});

// ==================== EARNING CREDIT HELPER ====================

// Credit earnings to vendor wallet (called after successful payment)
// For Route vendors: Records the transaction for tracking (actual payment via Route transfer)
// For non-Route vendors: Adds to pending balance (old flow)
const creditVendorEarnings = async (params: {
  vendorId: string;
  amount: number;
  serviceType: 'events' | 'movie_watch';
  referenceType: 'event_booking' | 'video_purchase';
  referenceId: string;
  metadata?: any;
  isGovernmentEvent?: boolean;
  razorpayTransferId?: string;
  razorpayPaymentId?: string;
}) => {
  const { vendorId, amount, serviceType, referenceType, referenceId, metadata, isGovernmentEvent, razorpayTransferId, razorpayPaymentId } = params;

  // Get platform fee - Government events have fixed 10% fee
  let platformFeePercentage: number;
  
  if (serviceType === 'events' && isGovernmentEvent) {
    platformFeePercentage = 10;
  } else {
    const feeKey = serviceType === 'events' ? 'event_platform_fee' : 'movie_watch_platform_fee';
    const platformFeeSetting = await PlatformSettings.findOne({ key: feeKey });
    platformFeePercentage = platformFeeSetting?.value || (serviceType === 'events' ? 20 : 50);
  }

  // Calculate amounts
  const platformFee = (amount * platformFeePercentage) / 100;
  const vendorEarnings = amount - platformFee;

  // Get or create vendor wallet
  const wallet = await getOrCreateWallet(vendorId, 'vendor');

  const holdDays = razorpayRouteService.getSettlementHoldDays();
  const availableAt = new Date();
  availableAt.setDate(availableAt.getDate() + holdDays);

  const isRouteVendor = !!wallet.razorpayLinkedAccountId;

  if (isRouteVendor && razorpayTransferId) {
    // Route vendor: Payment is handled by Razorpay Route transfer
    if (serviceType === 'movie_watch') {
      // Watch movie: on_hold=false → Razorpay auto-settles to vendor's bank
      // Only track earnings for dashboard, don't add to withdrawable balance
      wallet.totalEarnings += vendorEarnings;
      await wallet.save();

      await WalletTransaction.create({
        walletId: wallet._id,
        userId: vendorId,
        type: 'credit',
        amount,
        platformFee,
        netAmount: vendorEarnings,
        description: `Video purchase - Route auto-settlement (paid directly to bank)`,
        referenceType,
        referenceId,
        serviceType,
        status: 'completed',
        razorpayTransferId,
        razorpayPaymentId,
        metadata: {
          ...metadata,
          isGovernmentEvent: false,
          platformFeePercentage,
          routeAutoSettle: true,
        }
      });
    } else {
      // Events: on_hold=true → Funds held on Route until admin approves withdrawal
      // Add to wallet balance so vendor can request withdrawal
      wallet.totalEarnings += vendorEarnings;
      wallet.balance += vendorEarnings;
      await wallet.save();

      await WalletTransaction.create({
        walletId: wallet._id,
        userId: vendorId,
        type: 'credit',
        amount,
        platformFee,
        netAmount: vendorEarnings,
        description: `${isGovernmentEvent ? 'Government event booking' : 'Event booking'} - Route payment (held until withdrawal approved)`,
        referenceType,
        referenceId,
        serviceType,
        status: 'completed',
        razorpayTransferId,
        razorpayPaymentId,
        metadata: {
          ...metadata,
          isGovernmentEvent: isGovernmentEvent || false,
          platformFeePercentage,
          routeOnHold: true,
        }
      });
    }
  } else {
    // Non-Route vendor: Old flow - add to pending balance for manual withdrawal
    wallet.pendingBalance += vendorEarnings;
    wallet.totalEarnings += vendorEarnings;
    await wallet.save();

    await WalletTransaction.create({
      walletId: wallet._id,
      userId: vendorId,
      type: 'pending_credit',
      amount,
      platformFee,
      netAmount: vendorEarnings,
      description: `${serviceType === 'events' ? (isGovernmentEvent ? 'Government event booking' : 'Event booking') : 'Video purchase'} earnings (available after ${holdDays} days)`,
      referenceType,
      referenceId,
      serviceType,
      status: 'completed',
      availableAt,
      metadata: {
        ...metadata,
        isGovernmentEvent: isGovernmentEvent || false,
        platformFeePercentage,
      }
    });
  }

  // Create platform fee transaction for admin tracking (always)
  await WalletTransaction.create({
    walletId: wallet._id,
    userId: vendorId,
    type: 'platform_fee',
    amount: platformFee,
    platformFee: 0,
    netAmount: platformFee,
    description: `Platform fee (${platformFeePercentage}%) from ${serviceType === 'events' ? (isGovernmentEvent ? 'government event booking' : 'event booking') : 'video purchase'}`,
    referenceType,
    referenceId,
    serviceType,
    status: 'completed',
    metadata: {
      ...metadata,
      isGovernmentEvent: isGovernmentEvent || false,
      platformFeePercentage,
    }
  });

  return { vendorEarnings, platformFee, platformFeePercentage, availableAt, isRouteVendor };
};

// Get vendor's linked account ID (used by payment controllers)
const getVendorLinkedAccountId = async (vendorId: string): Promise<string | null> => {
  const wallet = await Wallet.findOne({ userId: vendorId });
  if (!wallet?.razorpayLinkedAccountId) {
    return null;
  }

  // If already activated in DB, return immediately
  if (wallet.razorpayAccountStatus === 'activated') {
    return wallet.razorpayLinkedAccountId;
  }

  // Sync live status from Razorpay (account may have been activated since last check)
  try {
    const fetchResult = await razorpayRouteService.fetchLinkedAccount(wallet.razorpayLinkedAccountId);
    if (fetchResult.success && fetchResult.data) {
      const liveStatus = fetchResult.data.status;
      
      // Update status in DB if it changed
      if (liveStatus !== wallet.razorpayAccountStatus) {
        wallet.razorpayAccountStatus = liveStatus as any;
        await wallet.save();
        console.log(`Synced Razorpay account status to '${liveStatus}' for vendor ${vendorId}`);
      }

      if (liveStatus === 'activated') {
        return wallet.razorpayLinkedAccountId;
      }
      
      // FOR TEST MODE: Allow transfers even if not fully activated yet
      // This helps the user see transfers in their dashboard during development
      if (process.env.NODE_ENV !== 'production' && (liveStatus === 'created' || liveStatus === 'needs_clarification')) {
        console.log(`Allowing transfer for vendor ${vendorId} in test mode with status: ${liveStatus}`);
        return wallet.razorpayLinkedAccountId;
      }

      if (liveStatus === 'suspended') {
        return null;
      }
    }
  } catch (err: any) {
    console.error('Failed to sync Razorpay account status:', err.message);
  }

  return null;
};

// Get platform fee percentage for a service
const getPlatformFeePercentage = async (serviceType: 'events' | 'movie_watch', isGovernmentEvent?: boolean): Promise<number> => {
  if (serviceType === 'events' && isGovernmentEvent) {
    return 10;
  }
  const feeKey = serviceType === 'events' ? 'event_platform_fee' : 'movie_watch_platform_fee';
  const platformFeeSetting = await PlatformSettings.findOne({ key: feeKey });
  return platformFeeSetting?.value || (serviceType === 'events' ? 20 : 50);
};

// Move pending funds to available balance (called by cron job)
const processPendingFunds = async () => {
  const now = new Date();

  // Find all pending transactions that are now available
  const pendingTransactions = await WalletTransaction.find({
    type: 'pending_credit',
    status: 'completed',
    availableAt: { $lte: now }
  });

  for (const transaction of pendingTransactions) {
    const wallet = await Wallet.findById(transaction.walletId);
    if (wallet) {
      // Move from pending to available
      wallet.pendingBalance -= transaction.netAmount;
      wallet.balance += transaction.netAmount;
      await wallet.save();

      // Create a record of the transfer
      await WalletTransaction.create({
        walletId: wallet._id,
        userId: transaction.userId,
        type: 'pending_to_available',
        amount: transaction.netAmount,
        platformFee: 0,
        netAmount: transaction.netAmount,
        description: 'Pending funds now available for withdrawal',
        referenceType: transaction.referenceType,
        referenceId: transaction.referenceId,
        serviceType: transaction.serviceType,
        status: 'completed'
      });

      // Mark original transaction as processed by changing type
      transaction.type = 'credit';
      await transaction.save();
    }
  }

  return pendingTransactions.length;
};

// Handle refund - deduct from vendor wallet
const handleRefund = async (params: {
  vendorId: string;
  amount: number;
  serviceType: 'events' | 'movie_watch';
  referenceType: 'event_booking' | 'video_purchase';
  referenceId: string;
  metadata?: any;
}) => {
  const { vendorId, amount, serviceType, referenceType, referenceId, metadata } = params;

  const wallet = await Wallet.findOne({ userId: vendorId });
  if (!wallet) return null;

  // Get platform fee settings
  const feeKey = serviceType === 'events' ? 'event_platform_fee' : 'movie_watch_platform_fee';
  const platformFeeSetting = await PlatformSettings.findOne({ key: feeKey });
  const platformFeePercentage = platformFeeSetting?.value || (serviceType === 'events' ? 20 : 50);

  // Calculate vendor's share that was credited
  const platformFee = (amount * platformFeePercentage) / 100;
  const vendorShare = amount - platformFee;

  // First try to deduct from pending balance
  if (wallet.pendingBalance >= vendorShare) {
    wallet.pendingBalance -= vendorShare;
  } else {
    // Deduct remaining from available balance
    const remainingToDeduct = vendorShare - wallet.pendingBalance;
    wallet.pendingBalance = 0;
    wallet.balance = Math.max(0, wallet.balance - remainingToDeduct);
  }
  
  wallet.totalEarnings -= vendorShare;
  await wallet.save();

  // Create refund transaction
  await WalletTransaction.create({
    walletId: wallet._id,
    userId: vendorId,
    type: 'debit',
    amount: vendorShare,
    platformFee: 0,
    netAmount: vendorShare,
    description: `Refund for ${serviceType === 'events' ? 'event booking' : 'video purchase'}`,
    referenceType: 'refund',
    referenceId,
    serviceType,
    status: 'completed',
    metadata
  });

  return { refundedAmount: vendorShare };
};

export const WalletController = {
  // Vendor/User
  getMyWallet,
  getWalletStats,
  getWalletTransactions,
  updateBankDetails,
  deleteBankDetails,
  requestWithdrawal,
  getMyWithdrawals,
  cancelWithdrawal,
  
  // Admin
  getAllWallets,
  getAllWithdrawals,
  processWithdrawal,
  getAdminWalletStats,
  
  // Helpers (for use in other controllers)
  getOrCreateWallet,
  creditVendorEarnings,
  processPendingFunds,
  handleRefund,
  getVendorLinkedAccountId,
  getPlatformFeePercentage,
};
