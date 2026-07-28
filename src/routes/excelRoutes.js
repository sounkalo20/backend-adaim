import express from 'express';
import {
    exportMembersExcel,
    exportContributionsExcel,
    exportExpensesExcel
} from '../services/excelService.js';
import { authenticate, isAdmin } from '../middlewares/auth.js';

const router = express.Router();

// Toutes les routes nécessitent une authentification et droits admin
router.use(authenticate);
router.use(isAdmin);

// Routes d'export Excel
router.get('/members', exportMembersExcel);
router.get('/contributions', exportContributionsExcel);
router.get('/expenses', exportExpensesExcel);

export default router;