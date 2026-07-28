import express from 'express';
import {
    exportMembersPDF,
    exportContributionsPDF,
    exportExpensesPDF,
    exportFinancialReportPDF
} from '../services/pdfService.js';
import { authenticate, isAdmin } from '../middlewares/auth.js';

const router = express.Router();

// Toutes les routes nécessitent une authentification et droits admin
router.use(authenticate);
router.use(isAdmin);

// Routes d'export
router.get('/members', exportMembersPDF);
router.get('/contributions', exportContributionsPDF);
router.get('/expenses', exportExpensesPDF);
router.get('/financial-report', exportFinancialReportPDF);

export default router;