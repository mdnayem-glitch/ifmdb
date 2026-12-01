import { v2 as cloudinary } from 'cloudinary';
import { CloudinaryStorage } from 'multer-storage-cloudinary';
import multer from 'multer';
import dotenv from 'dotenv';
import { Request } from 'express'; // Import the Request type

dotenv.config();


// Configure cloudinary
cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET
});

// Create storage engine
const storage = new CloudinaryStorage({
  cloudinary: cloudinary,
  params: {
    folder: (req: Request, file: Express.Multer.File) => {
      if (req.originalUrl.includes('/products')) {
        return 'restaurant-products';
      } else if (req.originalUrl.includes('/event-categories')) {
        return 'event-categories';
      } else if (req.originalUrl.includes('/events')) {
        return 'events';
      } else if (req.originalUrl.includes('/categories')) {
        return 'restaurant-categories';
      } else if (req.originalUrl.includes('/banners')) {
        return 'restaurant-banners';
      } else if (req.originalUrl.includes('/blogs')) {
        return 'restaurant-blogs';
      } else if (req.originalUrl.includes('/auth/profile') || req.originalUrl.includes('/auth/update')) {
        return 'user-profiles';
      } else if (req.originalUrl.includes('/vendors')) {
        return 'vendor-kyc';
      } else if (req.originalUrl.includes('/general-settings')) {
        return 'general-settings';
      }
      return 'restaurant-uploads';
    },
    allowed_formats: ['jpg', 'jpeg', 'png', 'webp', 'avif','gif'],
    transformation: [{ width: 1200, height: 600, crop: 'limit' }] // Appropriate for banners
  } as any
});

// Initialize multer upload
const upload = multer({ storage });

// Storage for raw/audio/subtitle files (no image crop transformations)
const mediaFileStorage = new CloudinaryStorage({
  cloudinary: cloudinary,
  params: {
    folder: () => 'watch-video-tracks',
    resource_type: 'auto',
    allowed_formats: ['vtt', 'srt', 'txt', 'mp3', 'aac', 'm4a', 'wav', 'ogg', 'flac', 'mp4', 'webm'],
  } as any,
});

const mediaFileUpload = multer({ storage: mediaFileStorage });

export { cloudinary, upload, mediaFileUpload };
