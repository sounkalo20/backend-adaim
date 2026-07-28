import { pool } from '../config/db.js';
import { AppError } from '../utils/errors.js';
import { validators } from '../utils/validators.js';
import bcrypt from 'bcryptjs';

// ============ INSCRIPTION PUBLIQUE ============
export const publicRegister = async (req, res, next) => {
    try {
        const {
            nom,
            prenom,
            email,
            telephone,
            mot_de_passe,
            adresse,
            job,
            is_admin = false
        } = req.body;

        // Validation
        const errors = {};
        if (!nom || nom.trim().length < 2) {
            errors.nom = 'Le nom doit contenir au moins 2 caractères';
        }
        if (nom && nom.length > 100) {
            errors.nom = 'Le nom ne doit pas dépasser 100 caractères';
        }
        if (!prenom || prenom.trim().length < 2) {
            errors.prenom = 'Le prénom doit contenir au moins 2 caractères';
        }
        if (prenom && prenom.length > 100) {
            errors.prenom = 'Le prénom ne doit pas dépasser 100 caractères';
        }
        if (!email || !validators.email(email)) {
            errors.email = 'Email invalide';
        }
        if (!telephone || !validators.phone(telephone)) {
            errors.telephone = 'Numéro de téléphone invalide (8-15 chiffres)';
        }
        if (!mot_de_passe || !validators.password(mot_de_passe)) {
            errors.mot_de_passe = 'Le mot de passe doit contenir au moins 8 caractères, une majuscule, une minuscule et un chiffre';
        }
        if (adresse && adresse.length > 500) {
            errors.adresse = 'L\'adresse ne doit pas dépasser 500 caractères';
        }
        if (job && job.length > 100) {
            errors.job = 'Le job ne doit pas dépasser 100 caractères';
        }

        if (Object.keys(errors).length > 0) {
            return res.status(400).json({
                status: 'fail',
                message: 'Données de validation invalides',
                errors
            });
        }

        // Vérifier si l'utilisateur existe déjà
        const [existing] = await pool.execute(
            'SELECT id FROM users WHERE email = ? OR telephone = ?',
            [email.trim(), telephone.trim()]
        );

        if (existing.length > 0) {
            throw new AppError('Un utilisateur avec cet email ou ce numéro de téléphone existe déjà', 400);
        }

        // Hasher le mot de passe
        const hashedPassword = await bcrypt.hash(mot_de_passe, 10);

        // Créer l'utilisateur
        const [result] = await pool.execute(
            `INSERT INTO users 
             (nom, prenom, email, telephone, mot_de_passe, adresse, job, is_admin, is_active) 
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
                nom.trim(),
                prenom.trim(),
                email.trim(),
                telephone.trim(),
                hashedPassword,
                adresse ? adresse.trim() : null,
                job ? job.trim() : null,
                Boolean(is_admin),
                true
            ]
        );

        const userId = result.insertId;

        // Journal d'activité (si on a un utilisateur système)
        try {
            await pool.execute(
                `INSERT INTO journal_activite (user_id, action, description, ip_address, user_agent) 
                 VALUES (?, ?, ?, ?, ?)`,
                [
                    userId,
                    'CREATION_COMPTE',
                    `Création du compte ${is_admin ? 'administrateur' : 'membre'} ${nom} ${prenom}`,
                    req.ip || '127.0.0.1',
                    req.headers['user-agent'] || 'Public Registration'
                ]
            );
        } catch (logError) {
            // Ignorer les erreurs de journal
            console.warn('Erreur de journal:', logError.message);
        }

        // Récupérer l'utilisateur créé
        const [user] = await pool.execute(
            `SELECT 
                id, nom, prenom, email, telephone, adresse, job, 
                photo, is_admin, is_active, date_inscription
            FROM users 
            WHERE id = ?`,
            [userId]
        );

        res.status(201).json({
            status: 'success',
            message: `Compte ${is_admin ? 'administrateur' : 'membre'} créé avec succès`,
            data: {
                user: user[0]
            }
        });
    } catch (error) {
        next(error);
    }
};