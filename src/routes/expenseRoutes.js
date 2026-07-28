import express from 'express';
import {
    getExpenses,
    getExpenseById,
    createExpense,
    updateExpense,
    deleteExpense,
    getExpenseStats
} from '../controllers/expenseController.js';
import { authenticate, isAdmin } from '../middlewares/auth.js';

const router = express.Router();

// Toutes les routes nécessitent une authentification
router.use(authenticate);

// Routes de lecture
router.get('/', getExpenses);
router.get('/stats', getExpenseStats);
router.get('/:id', getExpenseById);

// Routes d'écriture (admins uniquement)
router.post('/', isAdmin, createExpense);
router.put('/:id', isAdmin, updateExpense);
router.delete('/:id', isAdmin, deleteExpense);

export default router;