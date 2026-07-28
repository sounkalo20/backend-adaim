import express from 'express';
import {
    register,
    login,
    getProfile,
    updateProfile,
    changePassword,
    logout
} from '../controllers/authController.js';
import {
    authenticate,
    isAdmin
} from '../middlewares/auth.js';
import {
    validateRegistration,
    validateLogin,
    validatePasswordChange,
    validateProfileUpdate
} from '../middlewares/validation.js';

const router = express.Router();

// Routes publiques
router.post('/register', validateRegistration, register);
router.post('/login', validateLogin, login);

// Routes protégées
router.use(authenticate); // Toutes les routes ci-dessous nécessitent une authentification

router.get('/profile', getProfile);
router.put('/profile', validateProfileUpdate, updateProfile);
router.put('/change-password', validatePasswordChange, changePassword);
router.post('/logout', logout);

export default router;