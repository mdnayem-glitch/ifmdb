import mongoose, { Document, Schema } from 'mongoose';
import bcrypt from 'bcrypt';
import { invalidateAuthUserCache, clearAuthUserCache } from '../../utils/userCache';


// const MenuBookmarkSchema = new Schema({
//   menuItemId: {
//     type: String,
//     required: true
//   },
//   hotelId: {
//     type: mongoose.Schema.Types.ObjectId,
//     ref: 'Hotel',
//     required: true
    
//   },
//   hotelName: {
//     type: String,
//     required: true
//   },
  
  
//   menuTitle: {
//     type: String,
//     required: true
//   },
//   menuImage: {
//     type: String,
//     required: true
//   },
//   menuPrice: {
//     type: Number,
//     required: true
//   },
//   bookmarkedAt: {
//     type: Date,
//     default: Date.now
//   }
// }, { _id: false });

export type VendorServiceType = 'film_trade' | 'events' | 'movie_watch';

export interface IUser extends Document {
  name: string;
  img: string;
  password: string;
  phone: string;
  email: string;
  role: 'admin' | 'vendor'|'user';
  otp?: string;
  otpExpires?: Date;
  googleId?: string;
  appleId?: string;
  authProvider: 'local' | 'google' | 'phone' | 'apple';
  packageFeatures?: string[];
  vendorServices?: VendorServiceType[];
  // Services with a currently-valid subscription/fee setup. For film_trade the
  // value is only present here when the subscription is not expired. Admin
  // panel menu uses this to hide film_trade menu items once the subscription
  // lapses. Populated on login and updated on renewal/expiry.
  vendorActiveServices?: VendorServiceType[];
  vendorApplicationId?: mongoose.Types.ObjectId;
  // Admin can block a vendor/user to stop their login and hide their content on the frontend
  isBlocked?: boolean;
  blockedAt?: Date;
  blockedReason?: string;
  // menuBookmarks?: typeof MenuBookmarkSchema[];
  comparePassword(password: string): Promise<boolean>;
  compareOtp(otp: string): boolean;
}



const userSchema: Schema = new Schema(
  {
    name: { type: String }, 
    password: { type: String }, 
    phone: { type: String }, // Non-unique sparse index defined below via userSchema.index
    email: { type: String, sparse: true, unique: true }, 
    img: { type: String },
    role: { type: String, enum: ['admin','vendor', 'user'], default: 'user' },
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
      type: mongoose.Schema.Types.ObjectId,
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
  },
  { timestamps: true }
);


userSchema.pre<IUser>('save', async function (next) {
  if (!this.isModified('password')) {
    return next();
  }
  const salt = await bcrypt.genSalt(10);
  this.password = await bcrypt.hash(this.password, salt);
  next();
});

userSchema.methods.comparePassword = async function (password: string): Promise<boolean> {
  return bcrypt.compare(password, this.password);
};

// Add method to compare OTP
userSchema.methods.compareOtp = function (otp: string): boolean {
  return this.otp === otp && this.otpExpires && this.otpExpires > new Date();
};


// Keep auth user LRU cache immediately consistent on any user write/delete
userSchema.post('save', function (doc: any) {
  if (doc?._id) invalidateAuthUserCache(doc._id);
});
userSchema.post('findOneAndUpdate', function (doc: any) {
  if (doc?._id) invalidateAuthUserCache(doc._id);
});
userSchema.post('findOneAndDelete', function (doc: any) {
  if (doc?._id) invalidateAuthUserCache(doc._id);
});
userSchema.post('updateOne', function () {
  const id = (this as any).getQuery?.()?._id;
  if (id) invalidateAuthUserCache(id);
  else clearAuthUserCache();
});
userSchema.post('deleteOne', function () {
  const id = (this as any).getQuery?.()?._id;
  if (id) invalidateAuthUserCache(id);
  else clearAuthUserCache();
});

// Indexes for fast login / OTP / dashboard queries
// Non-unique sparse index on phone (intentionally non-unique — see scripts/drop-phone-index.ts)
userSchema.index({ phone: 1 }, { sparse: true });
userSchema.index({ role: 1, createdAt: -1 });
userSchema.index({ createdAt: -1 });

export const User = mongoose.model<IUser>('User', userSchema);
