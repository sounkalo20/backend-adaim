import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { pool } from '../config/db.js';
import { AppError } from '../utils/errors.js';
import { validators } from '../utils/validators.js';

// Génération du token JWT
const generateToken = (userId) => {
    return jwt.sign(
        { userId },
        process.env.JWT_SECRET,
        { expiresIn: process.env.JWT_EXPIRES_IN || '7d' }
    );
};

// Création de la session
const createSession = async (userId, token, ipAddress, userAgent) => {
    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + 7); // 7 jours

    await pool.execute(
        `INSERT INTO sessions (id, user_id, token, ip_address, user_agent, expires_at) 
         VALUES (UUID(), ?, ?, ?, ?, ?)`,
        [userId, token, ipAddress || 'unknown', userAgent || 'unknown', expiresAt]
    );
};

// Enregistrement dans le journal d'activité
const logActivity = async (userId, action, description, ipAddress, userAgent) => {
    await pool.execute(
        `INSERT INTO journal_activite (user_id, action, description, ip_address, user_agent) 
         VALUES (?, ?, ?, ?, ?)`,
        [userId, action, description, ipAddress, userAgent]
    );
};

// ============ INSCRIPTION ============
export const register = async (req, res, next) => {
    try {
        const { nom, prenom, email, telephone, mot_de_passe, adresse, job } = req.body;

        // Vérifier si l'utilisateur existe déjà
        const [existing] = await pool.execute(
            'SELECT id FROM users WHERE email = ? OR telephone = ?',
            [email, telephone]
        );

        if (existing.length > 0) {
            throw new AppError('Un utilisateur avec cet email ou ce numéro de téléphone existe déjà', 400);
        }

        // Hasher le mot de passe
        const hashedPassword = await bcrypt.hash(mot_de_passe, 10);

        // Créer l'utilisateur
        const [result] = await pool.execute(
            `INSERT INTO users (nom, prenom, email, telephone, mot_de_passe, adresse, job, is_admin) 
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
            [nom, prenom, email, telephone, hashedPassword, adresse || null, job || null, false]
        );

        const userId = result.insertId;

        // Enregistrer dans le journal
        await logActivity(
            userId,
            'INSCRIPTION',
            `Nouvel utilisateur inscrit: ${nom} ${prenom}`,
            req.ip,
            req.headers['user-agent']
        );

        // Générer le token et créer la session
        const token = generateToken(userId);
        await createSession(userId, token, req.ip, req.headers['user-agent']);

        // Récupérer l'utilisateur créé
        const [user] = await pool.execute(
            'SELECT id, nom, prenom, email, telephone, adresse, job, photo, is_admin FROM users WHERE id = ?',
            [userId]
        );

        res.status(201).json({
            status: 'success',
            message: 'Inscription réussie',
            data: {
                user: user[0],
                token
            }
        });
    } catch (error) {
        next(error);
    }
};

// ============ CONNEXION ============
export const login = async (req, res, next) => {
    try {
        const { identifier, mot_de_passe } = req.body;

        // Déterminer si l'identifiant est un email ou un téléphone
        const isEmail = validators.email(identifier);
        const isPhone = validators.phone(identifier);

        let query = 'SELECT * FROM users WHERE ';
        let params;

        if (isEmail) {
            query += 'email = ? AND is_active = TRUE';
            params = [identifier];
        } else if (isPhone) {
            query += 'telephone = ? AND is_active = TRUE';
            params = [identifier];
        } else {
            throw new AppError('Identifiant invalide', 400);
        }

        const [users] = await pool.execute(query, params);

        if (users.length === 0) {
            throw new AppError('Utilisateur non trouvé', 401);
        }

        const user = users[0];

        // Vérifier le mot de passe
        const isValidPassword = await bcrypt.compare(mot_de_passe, user.mot_de_passe);
        if (!isValidPassword) {
            throw new AppError('Mot de passe incorrect', 401);
        }

        // Mettre à jour last_login
        await pool.execute(
            'UPDATE users SET last_login = NOW() WHERE id = ?',
            [user.id]
        );

        // Générer le token et créer la session
        const token = generateToken(user.id);
        await createSession(user.id, token, req.ip, req.headers['user-agent']);

        // Enregistrer dans le journal
        await logActivity(
            user.id,
            'CONNEXION',
            `Connexion de ${user.nom} ${user.prenom}`,
            req.ip,
            req.headers['user-agent']
        );

        // Ne pas renvoyer le mot de passe
        delete user.mot_de_passe;

        res.status(200).json({
            status: 'success',
            message: 'Connexion réussie',
            data: {
                user: {
                    id: user.id,
                    nom: user.nom,
                    prenom: user.prenom,
                    email: user.email,
                    telephone: user.telephone,
                    adresse: user.adresse,
                    job: user.job,
                    photo: user.photo,
                    is_admin: user.is_admin,
                    date_inscription: user.date_inscription
                },
                token
            }
        });
    } catch (error) {
        next(error);
    }
};

// ============ PROFIL CONNECTÉ ============
export const getProfile = async (req, res, next) => {
    try {
        // L'utilisateur est déjà attaché à req.user par le middleware auth
        res.status(200).json({
            status: 'success',
            data: {
                user: req.user
            }
        });
    } catch (error) {
        next(error);
    }
};

// ============ MODIFICATION DU PROFIL ============
export const updateProfile = async (req, res, next) => {
    try {
        const userId = req.user.id;
        const { nom, prenom, email, telephone, adresse, job } = req.body;

        // Vérifier si l'email ou le téléphone existe déjà chez un autre utilisateur
        if (email) {
            const [existing] = await pool.execute(
                'SELECT id FROM users WHERE (email = ? OR telephone = ?) AND id != ?',
                [email, telephone || '', userId]
            );
            if (existing.length > 0) {
                throw new AppError('Cet email ou numéro de téléphone est déjà utilisé par un autre utilisateur', 400);
            }
        }

        // Construire la requête de mise à jour dynamique
        const updates = [];
        const values = [];

        if (nom) { updates.push('nom = ?'); values.push(nom); }
        if (prenom) { updates.push('prenom = ?'); values.push(prenom); }
        if (email) { updates.push('email = ?'); values.push(email); }
        if (telephone) { updates.push('telephone = ?'); values.push(telephone); }
        if (adresse !== undefined) { updates.push('adresse = ?'); values.push(adresse); }
        if (job !== undefined) { updates.push('job = ?'); values.push(job); }

        if (updates.length === 0) {
            throw new AppError('Aucune donnée à mettre à jour', 400);
        }

        values.push(userId);

        await pool.execute(
            `UPDATE users SET ${updates.join(', ')} WHERE id = ?`,
            values
        );

        // Enregistrer dans le journal
        await logActivity(
            userId,
            'MODIFICATION_PROFIL',
            `Profil modifié pour ${req.user.nom} ${req.user.prenom}`,
            req.ip,
            req.headers['user-agent']
        );

        // Récupérer les nouvelles informations
        const [users] = await pool.execute(
            'SELECT id, nom, prenom, email, telephone, adresse, job, photo, is_admin FROM users WHERE id = ?',
            [userId]
        );

        res.status(200).json({
            status: 'success',
            message: 'Profil mis à jour avec succès',
            data: {
                user: users[0]
            }
        });
    } catch (error) {
        next(error);
    }
};

// ============ CHANGEMENT DE MOT DE PASSE ============
export const changePassword = async (req, res, next) => {
    try {
        const userId = req.user.id;
        const { mot_de_passe_actuel, nouveau_mot_de_passe } = req.body;

        // Récupérer l'utilisateur avec son mot de passe actuel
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

        // Supprimer toutes les sessions de l'utilisateur sauf la session actuelle
        await pool.execute(
            'DELETE FROM sessions WHERE user_id = ? AND token != ?',
            [userId, req.token]
        );

        // Enregistrer dans le journal
        await logActivity(
            userId,
            'CHANGEMENT_MOT_DE_PASSE',
            `Changement de mot de passe pour ${req.user.nom} ${req.user.prenom}`,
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

// ============ DÉCONNEXION ============
export const logout = async (req, res, next) => {
    try {
        const userId = req.user.id;
        const token = req.token;

        // Supprimer la session actuelle
        await pool.execute(
            'DELETE FROM sessions WHERE user_id = ? AND token = ?',
            [userId, token]
        );

        // Enregistrer dans le journal
        await logActivity(
            userId,
            'DECONNEXION',
            `Déconnexion de ${req.user.nom} ${req.user.prenom}`,
            req.ip,
            req.headers['user-agent']
        );

        res.status(200).json({
            status: 'success',
            message: 'Déconnexion réussie'
        });
    } catch (error) {
        next(error);
    }
};