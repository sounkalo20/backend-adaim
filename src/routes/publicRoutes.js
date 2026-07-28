import express from 'express';
import { publicRegister } from '../controllers/publicAuthController.js';

const router = express.Router();

// Route publique pour l'inscription (sans authentification)
router.post('/register', publicRegister);

export default router;