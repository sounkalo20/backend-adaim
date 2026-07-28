import express from 'express';
import {
    getStats,
    getContributionsMensuelles,
    getDepensesMensuelles,
    getDepensesParCategorie,
    getTopContributeurs,
    getStatsAnnee,
    getDashboardData
} from '../controllers/dashboardController.js';
import { authenticate } from '../middlewares/auth.js';

const router = express.Router();

// Toutes les routes du dashboard nécessitent une authentification
router.use(authenticate);

// Routes principales
router.get('/stats', getStats);
router.get('/contributions-mensuelles', getContributionsMensuelles);
router.get('/depenses-mensuelles', getDepensesMensuelles);
router.get('/depenses-par-categorie', getDepensesParCategorie);
router.get('/top-contributeurs', getTopContributeurs);
router.get('/stats-annee', getStatsAnnee);

// Route complète pour le tableau de bord
router.get('/dashboard-data', getDashboardData);

export default router;