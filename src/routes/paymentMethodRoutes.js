import express from 'express';
import {
    getPaymentMethods,
    getPaymentMethodById,
    createPaymentMethod,
    updatePaymentMethod,
    deletePaymentMethod,
    togglePaymentMethodStatus
} from '../controllers/paymentMethodController.js';
import { authenticate, isAdmin } from '../middlewares/auth.js';

const router = express.Router();

// Toutes les routes nécessitent une authentification
router.use(authenticate);

// Routes de lecture
router.get('/', getPaymentMethods);
router.get('/:id', getPaymentMethodById);

// Routes d'écriture (admins uniquement)
router.post('/', isAdmin, createPaymentMethod);
router.put('/:id', isAdmin, updatePaymentMethod);
router.delete('/:id', isAdmin, deletePaymentMethod);
router.patch('/:id/toggle-status', isAdmin, togglePaymentMethodStatus);

export default router;