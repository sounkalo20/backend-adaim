import jwt from 'jsonwebtoken';
import { pool } from '../config/db.js';
import { AppError } from '../utils/errors.js';

export const authenticate = async (req, res, next) => {
    try {
        // Récupérer le token du header Authorization
        const authHeader = req.headers.authorization;
        if (!authHeader || !authHeader.startsWith('Bearer ')) {
            throw new AppError('Vous devez être connecté pour accéder à cette ressource', 401);
        }

        const token = authHeader.split(' ')[1];

        // Vérifier le token
        const decoded = jwt.verify(token, process.env.JWT_SECRET);

        // Vérifier si la session existe
        const [sessions] = await pool.execute(
            'SELECT * FROM sessions WHERE user_id = ? AND token = ? AND expires_at > NOW()',
            [decoded.userId, token]
        );

        if (sessions.length === 0) {
            throw new AppError('Session expirée ou invalide', 401);
        }

        // Récupérer l'utilisateur
        const [users] = await pool.execute(
            'SELECT id, nom, prenom, email, telephone, adresse, job, photo, is_admin, is_active FROM users WHERE id = ? AND is_active = TRUE',
            [decoded.userId]
        );

        if (users.length === 0) {
            throw new AppError('Utilisateur non trouvé ou désactivé', 401);
        }

        req.user = users[0];
        req.token = token;
        next();
    } catch (error) {
        if (error.name === 'JsonWebTokenError') {
            next(new AppError('Token invalide', 401));
        } else if (error.name === 'TokenExpiredError') {
            next(new AppError('Token expiré', 401));
        } else {
            next(error);
        }
    }
};

// Middleware pour vérifier si l'utilisateur est administrateur
export const isAdmin = async (req, res, next) => {
    try {
        if (!req.user || !req.user.is_admin) {
            throw new AppError('Accès non autorisé - Droits administrateur requis', 403);
        }
        next();
    } catch (error) {
        next(error);
    }
};