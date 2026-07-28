import express from 'express';
import {
    getProfile,
    updateProfile,
    changePassword,
    updatePhoto,
    deletePhoto
} from '../controllers/profileController.js';
import { authenticate } from '../middlewares/auth.js';
import {
    validateProfileUpdate,
    validatePasswordChange
} from '../middlewares/validation.js';
import { uploadPhoto } from '../config/multer.js';

const router = express.Router();

// Toutes les routes nécessitent une authentification
router.use(authenticate);

// Routes
router.get('/', getProfile);
router.put('/', validateProfileUpdate, updateProfile);
router.put('/change-password', validatePasswordChange, changePassword);
router.post('/photo', uploadPhoto, updatePhoto);
router.delete('/photo', deletePhoto);

export default router;