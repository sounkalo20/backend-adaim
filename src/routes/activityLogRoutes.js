import express from 'express';
import {
    getActivityLogs,
    getActionTypes,
    getActivityStats
} from '../controllers/activityLogController.js';
import { authenticate, isAdmin } from '../middlewares/auth.js';

const router = express.Router();

// Toutes les routes nécessitent une authentification
router.use(authenticate);

// Routes réservées aux administrateurs
router.use(isAdmin);

// Routes
router.get('/', getActivityLogs);
router.get('/actions', getActionTypes);
router.get('/stats', getActivityStats);

export default router;