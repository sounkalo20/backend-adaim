import express from 'express';
import {
    getContributions,
    getContributionById,
    createContribution,
    updateContribution,
    deleteContribution,
    getContributionStats
} from '../controllers/contributionController.js';
import { authenticate, isAdmin } from '../middlewares/auth.js';

const router = express.Router();

// Toutes les routes nécessitent une authentification
router.use(authenticate);

// Routes de lecture (membres et admins)
router.get('/', getContributions);
router.get('/stats', getContributionStats);
router.get('/:id', getContributionById);

// Routes d'écriture (admins uniquement)
router.post('/', isAdmin, createContribution);
router.put('/:id', isAdmin, updateContribution);
router.delete('/:id', isAdmin, deleteContribution);

export default router;