import express from 'express';
import {
    getMembers,
    getMemberById,
    createMember,
    updateMember,
    deleteMember,
    toggleMemberStatus,
    promoteToAdmin,
    demoteFromAdmin
} from '../controllers/memberController.js';
import { authenticate, isAdmin } from '../middlewares/auth.js';

const router = express.Router();

// Toutes les routes nécessitent une authentification
router.use(authenticate);

// Routes publiques pour les membres (lecture seule)
router.get('/', getMembers);
router.get('/:id', getMemberById);

// Routes réservées aux administrateurs
router.post('/', isAdmin, createMember);
router.put('/:id', isAdmin, updateMember);
router.delete('/:id', isAdmin, deleteMember);
router.patch('/:id/toggle-status', isAdmin, toggleMemberStatus);
router.patch('/:id/promote', isAdmin, promoteToAdmin);
router.patch('/:id/demote', isAdmin, demoteFromAdmin);

export default router;