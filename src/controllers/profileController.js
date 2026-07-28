import { pool } from '../config/db.js';
import { AppError } from '../utils/errors.js';
import { validators } from '../utils/validators.js';
import bcrypt from 'bcryptjs';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { dirname } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// ============ LOG ACTIVITY ============
const logActivity = async (userId, action, description, ipAddress, userAgent) => {
    await pool.execute(
        `INSERT INTO journal_activite (user_id, action, description, ip_address, user_agent) 
         VALUES (?, ?, ?, ?, ?)`,
        [userId, action, description, ipAddress, userAgent]
    );
};

// ============ SUPPRIMER UN FICHIER ============
const deleteFile = (filePath) => {
    if (!filePath) return;
    const fullPath = path.join(__dirname, '../../uploads/profiles', path.basename(filePath));
    if (fs.existsSync(fullPath)) {
        fs.unlinkSync(fullPath);
    }
};

// ============ OBTENIR LE PROFIL ============
export const getProfile = async (req, res, next) => {
    try {
        const userId = req.user.id;

        const [users] = await pool.execute(
            `SELECT 
                id,
                nom,
                prenom,
                email,
                telephone,
                adresse,
                job,
                photo,
                is_admin,
                is_active,
                date_inscription,
                last_login,
                created_at,
                updated_at
            FROM users 
            WHERE id = ?`,
            [userId]
        );

        if (users.length === 0) {
            throw new AppError('Utilisateur non trouvé', 404);
        }

        const user = users[0];
        user.photo_url = user.photo ? `/uploads/profiles/${user.photo}` : null;

        res.status(200).json({
            status: 'success',
            data: {
                user
            }
        });
    } catch (error) {
        next(error);
    }
};

// ============ MODIFIER LE PROFIL ============
export const updateProfile = async (req, res, next) => {
    try {
        const userId = req.user.id;
        const {
            nom,
            prenom,
            email,
            telephone,
            adresse,
            job
        } = req.body;

        // Validation
        const errors = {};
        if (nom && nom.length < 2) errors.nom = 'Le nom doit contenir au moins 2 caractères';
        if (nom && nom.length > 100) errors.nom = 'Le nom ne doit pas dépasser 100 caractères';
        if (prenom && prenom.length < 2) errors.prenom = 'Le prénom doit contenir au moins 2 caractères';
        if (prenom && prenom.length > 100) errors.prenom = 'Le prénom ne doit pas dépasser 100 caractères';
        if (email && !validators.email(email)) errors.email = 'Email invalide';
        if (telephone && !validators.phone(telephone)) errors.telephone = 'Numéro de téléphone invalide';
        if (adresse && adresse.length > 500) errors.adresse = 'L\'adresse ne doit pas dépasser 500 caractères';
        if (job && job.length > 100) errors.job = 'Le job ne doit pas dépasser 100 caractères';

        if (Object.keys(errors).length > 0) {
            return res.status(400).json({
                status: 'fail',
                message: 'Données de validation invalides',
                errors
            });
        }

        // Vérifier les doublons
        if (email || telephone) {
            let query = 'SELECT id FROM users WHERE id != ? AND (';
            let conditions = [];
            let params = [userId];

            if (email) {
                conditions.push('email = ?');
                params.push(email);
            }
            if (telephone) {
                conditions.push('telephone = ?');
                params.push(telephone);
            }

            query += conditions.join(' OR ') + ')';

            const [duplicates] = await pool.execute(query, params);
            if (duplicates.length > 0) {
                throw new AppError('Cet email ou numéro de téléphone est déjà utilisé par un autre utilisateur', 400);
            }
        }

        // Construction de la requête de mise à jour
        const updates = [];
        const values = [];

        if (nom) { updates.push('nom = ?'); values.push(nom.trim()); }
        if (prenom) { updates.push('prenom = ?'); values.push(prenom.trim()); }
        if (email) { updates.push('email = ?'); values.push(email.trim()); }
        if (telephone) { updates.push('telephone = ?'); values.push(telephone.trim()); }
        if (adresse !== undefined) { updates.push('adresse = ?'); values.push(adresse ? adresse.trim() : null); }
        if (job !== undefined) { updates.push('job = ?'); values.push(job ? job.trim() : null); }

        if (updates.length === 0) {
            throw new AppError('Aucune donnée à mettre à jour', 400);
        }

        values.push(userId);

        await pool.execute(
            `UPDATE users SET ${updates.join(', ')} WHERE id = ?`,
            values
        );

        // Journal d'activité
        await logActivity(
            userId,
            'MODIFICATION_PROFIL',
            `Modification du profil`,
            req.ip,
            req.headers['user-agent']
        );

        // Récupérer le profil mis à jour
        const [users] = await pool.execute(
            `SELECT 
                id,
                nom,
                prenom,
                email,
                telephone,
                adresse,
                job,
                photo,
                is_admin,
                is_active,
                date_inscription,
                last_login,
                created_at,
                updated_at
            FROM users 
            WHERE id = ?`,
            [userId]
        );

        const user = users[0];
        user.photo_url = user.photo ? `/uploads/profiles/${user.photo}` : null;

        res.status(200).json({
            status: 'success',
            message: 'Profil mis à jour avec succès',
            data: {
                user
            }
        });
    } catch (error) {
        next(error);
    }
};

// ============ CHANGER LE MOT DE PASSE ============
export const changePassword = async (req, res, next) => {
    try {
        const userId = req.user.id;
        const { mot_de_passe_actuel, nouveau_mot_de_passe } = req.body;

        // Validation
        const errors = {};
        if (!mot_de_passe_actuel) {
            errors.mot_de_passe_actuel = 'Le mot de passe actuel est requis';
        }
        if (!nouveau_mot_de_passe) {
            errors.nouveau_mot_de_passe = 'Le nouveau mot de passe est requis';
        } else if (!validators.password(nouveau_mot_de_passe)) {
            errors.nouveau_mot_de_passe = 'Le mot de passe doit contenir au moins 8 caractères, une majuscule, une minuscule et un chiffre';
        }

        if (Object.keys(errors).length > 0) {
            return res.status(400).json({
                status: 'fail',
                message: 'Données de validation invalides',
                errors
            });
        }

        // Récupérer le mot de passe actuel
        const [users] = await pool.execute(
            'SELECT mot_de_passe FROM users WHERE id = ?',
            [userId]
        );

        if (users.length === 0) {
            throw new AppError('Utilisateur non trouvé', 404);
        }

        // Vérifier le mot de passe actuel
        const isValidPassword = await bcrypt.compare(mot_de_passe_actuel, users[0].mot_de_passe);
        if (!isValidPassword) {
            throw new AppError('Mot de passe actuel incorrect', 401);
        }

        // Hasher le nouveau mot de passe
        const hashedPassword = await bcrypt.hash(nouveau_mot_de_passe, 10);

        // Mettre à jour le mot de passe
        await pool.execute(
            'UPDATE users SET mot_de_passe = ? WHERE id = ?',
            [hashedPassword, userId]
        );

        // Supprimer toutes les sessions sauf la session actuelle
        await pool.execute(
            'DELETE FROM sessions WHERE user_id = ? AND token != ?',
            [userId, req.token]
        );

        // Journal d'activité
        await logActivity(
            userId,
            'CHANGEMENT_MOT_DE_PASSE',
            `Changement de mot de passe`,
            req.ip,
            req.headers['user-agent']
        );

        res.status(200).json({
            status: 'success',
            message: 'Mot de passe changé avec succès. Vous avez été déconnecté des autres appareils.'
        });
    } catch (error) {
        next(error);
    }
};

// ============ CHANGER LA PHOTO ============
export const updatePhoto = async (req, res, next) => {
    try {
        const userId = req.user.id;
        const photo = req.file;

        if (!photo) {
            throw new AppError('Aucune photo fournie', 400);
        }

        // Récupérer l'ancienne photo
        const [users] = await pool.execute(
            'SELECT photo FROM users WHERE id = ?',
            [userId]
        );

        if (users.length === 0) {
            deleteFile(photo.filename);
            throw new AppError('Utilisateur non trouvé', 404);
        }

        // Supprimer l'ancienne photo
        if (users[0].photo) {
            deleteFile(users[0].photo);
        }

        // Mettre à jour la photo
        await pool.execute(
            'UPDATE users SET photo = ? WHERE id = ?',
            [photo.filename, userId]
        );

        // Journal d'activité
        await logActivity(
            userId,
            'CHANGEMENT_PHOTO',
            `Changement de photo de profil`,
            req.ip,
            req.headers['user-agent']
        );

        res.status(200).json({
            status: 'success',
            message: 'Photo mise à jour avec succès',
            data: {
                photo: photo.filename,
                photo_url: `/uploads/profiles/${photo.filename}`
            }
        });
    } catch (error) {
        if (req.file) {
            deleteFile(req.file.filename);
        }
        next(error);
    }
};

// ============ SUPPRIMER LA PHOTO ============
export const deletePhoto = async (req, res, next) => {
    try {
        const userId = req.user.id;

        // Récupérer la photo
        const [users] = await pool.execute(
            'SELECT photo FROM users WHERE id = ?',
            [userId]
        );

        if (users.length === 0) {
            throw new AppError('Utilisateur non trouvé', 404);
        }

        if (!users[0].photo) {
            throw new AppError('Aucune photo à supprimer', 400);
        }

        // Supprimer la photo
        deleteFile(users[0].photo);

        // Mettre à jour la base de données
        await pool.execute(
            'UPDATE users SET photo = NULL WHERE id = ?',
            [userId]
        );

        // Journal d'activité
        await logActivity(
            userId,
            'SUPPRESSION_PHOTO',
            `Suppression de la photo de profil`,
            req.ip,
            req.headers['user-agent']
        );

        res.status(200).json({
            status: 'success',
            message: 'Photo supprimée avec succès'
        });
    } catch (error) {
        next(error);
    }
};