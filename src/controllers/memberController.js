import { pool } from '../config/db.js';
import { AppError } from '../utils/errors.js';
import { validators } from '../utils/validators.js';
import bcrypt from 'bcryptjs';

// ============ LOG ACTIVITY ============
const logActivity = async (userId, action, description, ipAddress, userAgent) => {
    await pool.execute(
        `INSERT INTO journal_activite (user_id, action, description, ip_address, user_agent) 
         VALUES (?, ?, ?, ?, ?)`,
        [userId, action, description, ipAddress, userAgent]
    );
};

// ============ LISTE DES MEMBRES ============
export const getMembers = async (req, res, next) => {
    try {
        const {
            page = 1,
            limit = 10,
            search = '',
            role = 'all',
            status = 'all',
            sort = 'created_at',
            order = 'DESC'
        } = req.query;

        const offset = (parseInt(page) - 1) * parseInt(limit);

        // Construction de la requête WHERE
        let whereConditions = [];
        let params = [];

        // Recherche
        if (search) {
            whereConditions.push(`
                (nom LIKE ? OR 
                 prenom LIKE ? OR 
                 email LIKE ? OR 
                 telephone LIKE ?)
            `);
            const searchParam = `%${search}%`;
            params.push(searchParam, searchParam, searchParam, searchParam);
        }

        // Filtre par rôle
        if (role === 'admin') {
            whereConditions.push('is_admin = TRUE');
        } else if (role === 'member') {
            whereConditions.push('is_admin = FALSE');
        }

        // Filtre par statut
        if (status === 'active') {
            whereConditions.push('is_active = TRUE');
        } else if (status === 'inactive') {
            whereConditions.push('is_active = FALSE');
        }

        const whereClause = whereConditions.length > 0
            ? `WHERE ${whereConditions.join(' AND ')}`
            : '';

        // Récupérer le nombre total
        const [countResult] = await pool.execute(
            `SELECT COUNT(*) as total FROM users ${whereClause}`,
            params
        );
        const total = countResult[0].total;

        // Récupérer les membres
        const limitInt = parseInt(limit);
        const offsetInt = parseInt(offset);
        const [members] = await pool.execute(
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
            ${whereClause}
            ORDER BY ${sort} ${order}
            LIMIT ${limitInt} OFFSET ${offsetInt}`,
            params
        );

        res.status(200).json({
            status: 'success',
            data: {
                members,
                pagination: {
                    page: parseInt(page),
                    limit: parseInt(limit),
                    total,
                    totalPages: Math.ceil(total / parseInt(limit))
                }
            }
        });
    } catch (error) {
        next(error);
    }
};

// ============ OBTENIR UN MEMBRE PAR ID ============
export const getMemberById = async (req, res, next) => {
    try {
        const { id } = req.params;

        const [members] = await pool.execute(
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
            [id]
        );

        if (members.length === 0) {
            throw new AppError('Membre non trouvé', 404);
        }

        res.status(200).json({
            status: 'success',
            data: {
                member: members[0]
            }
        });
    } catch (error) {
        next(error);
    }
};

// ============ CRÉER UN MEMBRE ============
export const createMember = async (req, res, next) => {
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
        if (!nom || nom.length < 2) errors.nom = 'Le nom doit contenir au moins 2 caractères';
        if (!prenom || prenom.length < 2) errors.prenom = 'Le prénom doit contenir au moins 2 caractères';
        if (!email || !validators.email(email)) errors.email = 'Email invalide';
        if (!telephone || !validators.phone(telephone)) errors.telephone = 'Numéro de téléphone invalide';
        if (!mot_de_passe || !validators.password(mot_de_passe)) {
            errors.mot_de_passe = 'Le mot de passe doit contenir au moins 8 caractères, une majuscule, une minuscule et un chiffre';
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
            [email, telephone]
        );

        if (existing.length > 0) {
            throw new AppError('Un membre avec cet email ou ce numéro de téléphone existe déjà', 400);
        }

        // Hasher le mot de passe
        const hashedPassword = await bcrypt.hash(mot_de_passe, 10);

        // Créer le membre
        const [result] = await pool.execute(
            `INSERT INTO users 
             (nom, prenom, email, telephone, mot_de_passe, adresse, job, is_admin, is_active) 
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, TRUE)`,
            [nom, prenom, email, telephone, hashedPassword, adresse || null, job || null, is_admin]
        );

        const userId = result.insertId;

        // Journal d'activité
        await logActivity(
            req.user.id,
            'CREATION_MEMBRE',
            `Création du membre ${nom} ${prenom}`,
            req.ip,
            req.headers['user-agent']
        );

        // Récupérer le membre créé
        const [member] = await pool.execute(
            `SELECT 
                id, nom, prenom, email, telephone, adresse, job, photo, 
                is_admin, is_active, date_inscription
            FROM users 
            WHERE id = ?`,
            [userId]
        );

        res.status(201).json({
            status: 'success',
            message: 'Membre créé avec succès',
            data: {
                member: member[0]
            }
        });
    } catch (error) {
        next(error);
    }
};

// ============ MODIFIER UN MEMBRE ============
export const updateMember = async (req, res, next) => {
    try {
        const { id } = req.params;
        const {
            nom,
            prenom,
            email,
            telephone,
            adresse,
            job,
            photo,
            is_admin
        } = req.body;

        // Vérifier si le membre existe
        const [existing] = await pool.execute(
            'SELECT id, is_admin, is_active FROM users WHERE id = ?',
            [id]
        );

        if (existing.length === 0) {
            throw new AppError('Membre non trouvé', 404);
        }

        // Validation
        const errors = {};
        if (nom && nom.length < 2) errors.nom = 'Le nom doit contenir au moins 2 caractères';
        if (prenom && prenom.length < 2) errors.prenom = 'Le prénom doit contenir au moins 2 caractères';
        if (email && !validators.email(email)) errors.email = 'Email invalide';
        if (telephone && !validators.phone(telephone)) errors.telephone = 'Numéro de téléphone invalide';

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
            let params = [id];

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
                throw new AppError('Un autre membre utilise déjà cet email ou numéro de téléphone', 400);
            }
        }

        // Construction de la requête de mise à jour
        const updates = [];
        const values = [];

        if (nom) { updates.push('nom = ?'); values.push(nom); }
        if (prenom) { updates.push('prenom = ?'); values.push(prenom); }
        if (email) { updates.push('email = ?'); values.push(email); }
        if (telephone) { updates.push('telephone = ?'); values.push(telephone); }
        if (adresse !== undefined) { updates.push('adresse = ?'); values.push(adresse); }
        if (job !== undefined) { updates.push('job = ?'); values.push(job); }
        if (photo !== undefined) { updates.push('photo = ?'); values.push(photo); }

        // Vérifier si c'est le dernier administrateur avant de modifier is_admin
        if (is_admin !== undefined && is_admin === false && existing[0].is_admin === true) {
            const [adminCount] = await pool.execute(
                'SELECT COUNT(*) as count FROM users WHERE is_admin = TRUE AND is_active = TRUE AND id != ?',
                [id]
            );
            if (adminCount[0].count === 0) {
                throw new AppError('Impossible de rétrograder le dernier administrateur', 400);
            }
            updates.push('is_admin = ?');
            values.push(is_admin);
        } else if (is_admin !== undefined) {
            updates.push('is_admin = ?');
            values.push(is_admin);
        }

        if (updates.length === 0) {
            throw new AppError('Aucune donnée à mettre à jour', 400);
        }

        values.push(id);

        await pool.execute(
            `UPDATE users SET ${updates.join(', ')} WHERE id = ?`,
            values
        );

        // Journal d'activité
        await logActivity(
            req.user.id,
            'MODIFICATION_MEMBRE',
            `Modification du membre ID: ${id}`,
            req.ip,
            req.headers['user-agent']
        );

        // Récupérer le membre mis à jour
        const [member] = await pool.execute(
            `SELECT 
                id, nom, prenom, email, telephone, adresse, job, photo, 
                is_admin, is_active, date_inscription
            FROM users 
            WHERE id = ?`,
            [id]
        );

        res.status(200).json({
            status: 'success',
            message: 'Membre mis à jour avec succès',
            data: {
                member: member[0]
            }
        });
    } catch (error) {
        next(error);
    }
};

// ============ SUPPRIMER UN MEMBRE ============
export const deleteMember = async (req, res, next) => {
    try {
        const { id } = req.params;

        // Vérifier si le membre existe
        const [existing] = await pool.execute(
            'SELECT id, is_admin, is_active FROM users WHERE id = ?',
            [id]
        );

        if (existing.length === 0) {
            throw new AppError('Membre non trouvé', 404);
        }

        // Vérifier si c'est le dernier administrateur
        if (existing[0].is_admin === true) {
            const [adminCount] = await pool.execute(
                'SELECT COUNT(*) as count FROM users WHERE is_admin = TRUE AND is_active = TRUE AND id != ?',
                [id]
            );
            if (adminCount[0].count === 0) {
                throw new AppError('Impossible de supprimer le dernier administrateur', 400);
            }
        }

        // Vérifier si le membre a des contributions ou dépenses
        const [hasData] = await pool.execute(
            `SELECT 
                (SELECT COUNT(*) FROM contributions WHERE user_id = ?) AS contributions,
                (SELECT COUNT(*) FROM depenses WHERE created_by = ?) AS depenses`,
            [id, id]
        );

        if (hasData[0].contributions > 0 || hasData[0].depenses > 0) {
            // Désactiver au lieu de supprimer
            await pool.execute(
                'UPDATE users SET is_active = FALSE WHERE id = ?',
                [id]
            );

            await logActivity(
                req.user.id,
                'DESACTIVATION_MEMBRE',
                `Désactivation du membre ID: ${id} (a des données associées)`,
                req.ip,
                req.headers['user-agent']
            );

            return res.status(200).json({
                status: 'success',
                message: 'Le membre a été désactivé car il possède des données associées',
                data: {
                    type: 'desactivated'
                }
            });
        }

        // Suppression définitive
        await pool.execute(
            'DELETE FROM users WHERE id = ?',
            [id]
        );

        await logActivity(
            req.user.id,
            'SUPPRESSION_MEMBRE',
            `Suppression du membre ID: ${id}`,
            req.ip,
            req.headers['user-agent']
        );

        res.status(200).json({
            status: 'success',
            message: 'Membre supprimé avec succès'
        });
    } catch (error) {
        next(error);
    }
};

// ============ (DÉS)ACTIVER UN MEMBRE ============
export const toggleMemberStatus = async (req, res, next) => {
    try {
        const { id } = req.params;
        const { action } = req.body; // 'activate' ou 'deactivate'

        // Vérifier si le membre existe
        const [existing] = await pool.execute(
            'SELECT id, is_admin, is_active FROM users WHERE id = ?',
            [id]
        );

        if (existing.length === 0) {
            throw new AppError('Membre non trouvé', 404);
        }

        const member = existing[0];

        // Vérifier si on tente de désactiver le dernier administrateur
        if (action === 'deactivate' && member.is_admin === true) {
            const [adminCount] = await pool.execute(
                'SELECT COUNT(*) as count FROM users WHERE is_admin = TRUE AND is_active = TRUE AND id != ?',
                [id]
            );
            if (adminCount[0].count === 0) {
                throw new AppError('Impossible de désactiver le dernier administrateur', 400);
            }
        }

        // Si on tente d'activer un membre déjà actif ou désactiver un membre déjà inactif
        if ((action === 'activate' && member.is_active === true) ||
            (action === 'deactivate' && member.is_active === false)) {
            throw new AppError(
                `Le membre est déjà ${member.is_active ? 'actif' : 'inactif'}`,
                400
            );
        }

        const newStatus = action === 'activate';
        await pool.execute(
            'UPDATE users SET is_active = ? WHERE id = ?',
            [newStatus, id]
        );

        const actionLabel = newStatus ? 'ACTIVATION' : 'DESACTIVATION';
        await logActivity(
            req.user.id,
            `${actionLabel}_MEMBRE`,
            `${actionLabel} du membre ${member.nom || ''} ${member.prenom || ''}`,
            req.ip,
            req.headers['user-agent']
        );

        res.status(200).json({
            status: 'success',
            message: `Membre ${newStatus ? 'activé' : 'désactivé'} avec succès`,
            data: {
                is_active: newStatus
            }
        });
    } catch (error) {
        next(error);
    }
};

// ============ PROMOUVOIR ADMINISTRATEUR ============
export const promoteToAdmin = async (req, res, next) => {
    try {
        const { id } = req.params;

        // Vérifier si le membre existe
        const [existing] = await pool.execute(
            'SELECT id, nom, prenom, is_admin, is_active FROM users WHERE id = ?',
            [id]
        );

        if (existing.length === 0) {
            throw new AppError('Membre non trouvé', 404);
        }

        const member = existing[0];

        if (member.is_admin === true) {
            throw new AppError('Ce membre est déjà administrateur', 400);
        }

        if (member.is_active === false) {
            throw new AppError('Impossible de promouvoir un membre inactif', 400);
        }

        await pool.execute(
            'UPDATE users SET is_admin = TRUE WHERE id = ?',
            [id]
        );

        // Journal d'activité
        await logActivity(
            req.user.id,
            'PROMOTION_ADMIN',
            `Promotion de ${member.nom} ${member.prenom} en administrateur`,
            req.ip,
            req.headers['user-agent']
        );

        // Notification (à implémenter)
        // await createNotification(member.id, 'promotion', `Vous avez été promu administrateur`);

        res.status(200).json({
            status: 'success',
            message: 'Membre promu administrateur avec succès',
            data: {
                is_admin: true
            }
        });
    } catch (error) {
        next(error);
    }
};

// ============ RETIRER LES DROITS ADMIN ============
export const demoteFromAdmin = async (req, res, next) => {
    try {
        const { id } = req.params;

        // Vérifier si le membre existe
        const [existing] = await pool.execute(
            'SELECT id, nom, prenom, is_admin, is_active FROM users WHERE id = ?',
            [id]
        );

        if (existing.length === 0) {
            throw new AppError('Membre non trouvé', 404);
        }

        const member = existing[0];

        if (member.is_admin === false) {
            throw new AppError('Ce membre n\'est pas administrateur', 400);
        }

        // Vérifier si c'est le dernier administrateur
        const [adminCount] = await pool.execute(
            'SELECT COUNT(*) as count FROM users WHERE is_admin = TRUE AND is_active = TRUE AND id != ?',
            [id]
        );

        if (adminCount[0].count === 0) {
            throw new AppError('Impossible de rétrograder le dernier administrateur', 400);
        }

        await pool.execute(
            'UPDATE users SET is_admin = FALSE WHERE id = ?',
            [id]
        );

        await logActivity(
            req.user.id,
            'RETRAIT_ADMIN',
            `Retrait des droits administrateur de ${member.nom} ${member.prenom}`,
            req.ip,
            req.headers['user-agent']
        );

        res.status(200).json({
            status: 'success',
            message: 'Droits administrateur retirés avec succès',
            data: {
                is_admin: false
            }
        });
    } catch (error) {
        next(error);
    }
};