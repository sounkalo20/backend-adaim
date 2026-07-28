import { pool } from '../config/db.js';
import { AppError } from '../utils/errors.js';

// ============ LOG ACTIVITY ============
const logActivity = async (userId, action, description, ipAddress, userAgent) => {
    await pool.execute(
        `INSERT INTO journal_activite (user_id, action, description, ip_address, user_agent) 
         VALUES (?, ?, ?, ?, ?)`,
        [userId, action, description, ipAddress, userAgent]
    );
};

// ============ LISTE DES MOYENS DE PAIEMENT ============
export const getPaymentMethods = async (req, res, next) => {
    try {
        const {
            page = 1,
            limit = 10,
            search = '',
            status = 'all',
            sort = 'nom',
            order = 'ASC'
        } = req.query;

        const offset = (parseInt(page) - 1) * parseInt(limit);

        let whereConditions = [];
        let params = [];

        // Recherche
        if (search) {
            whereConditions.push('(nom LIKE ? OR numero_associe LIKE ?)');
            const searchParam = `%${search}%`;
            params.push(searchParam, searchParam);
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
            `SELECT COUNT(*) as total FROM moyens_paiement ${whereClause}`,
            params
        );
        const total = countResult[0].total;

        // Récupérer les moyens de paiement
        const limitInt = parseInt(limit);
        const offsetInt = parseInt(offset);
        const [paymentMethods] = await pool.execute(
            `SELECT 
                id,
                nom,
                couleur,
                icone,
                numero_associe,
                is_active,
                created_at,
                updated_at
            FROM moyens_paiement
            ${whereClause}
            ORDER BY ${sort} ${order}
            LIMIT ${limitInt} OFFSET ${offsetInt}`,
            params
        );

        res.status(200).json({
            status: 'success',
            data: {
                paymentMethods,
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

// ============ OBTENIR UN MOYEN DE PAIEMENT PAR ID ============
export const getPaymentMethodById = async (req, res, next) => {
    try {
        const { id } = req.params;

        const [paymentMethods] = await pool.execute(
            `SELECT 
                id,
                nom,
                couleur,
                icone,
                numero_associe,
                is_active,
                created_at,
                updated_at
            FROM moyens_paiement
            WHERE id = ?`,
            [id]
        );

        if (paymentMethods.length === 0) {
            throw new AppError('Moyen de paiement non trouvé', 404);
        }

        res.status(200).json({
            status: 'success',
            data: {
                paymentMethod: paymentMethods[0]
            }
        });
    } catch (error) {
        next(error);
    }
};

// ============ CRÉER UN MOYEN DE PAIEMENT ============
export const createPaymentMethod = async (req, res, next) => {
    try {
        const {
            nom,
            couleur = '#6366f1',
            icone,
            numero_associe,
            is_active = true
        } = req.body;

        // Validation
        const errors = {};
        if (!nom || nom.length < 2) {
            errors.nom = 'Le nom doit contenir au moins 2 caractères';
        }
        if (couleur && !/^#[0-9A-Fa-f]{6}$/.test(couleur)) {
            errors.couleur = 'La couleur doit être au format hexadécimal (#RRGGBB)';
        }

        if (Object.keys(errors).length > 0) {
            return res.status(400).json({
                status: 'fail',
                message: 'Données de validation invalides',
                errors
            });
        }

        // Vérifier si le nom existe déjà
        const [existing] = await pool.execute(
            'SELECT id FROM moyens_paiement WHERE nom = ?',
            [nom]
        );
        if (existing.length > 0) {
            throw new AppError('Un moyen de paiement avec ce nom existe déjà', 400);
        }

        const [result] = await pool.execute(
            `INSERT INTO moyens_paiement 
             (nom, couleur, icone, numero_associe, is_active) 
             VALUES (?, ?, ?, ?, ?)`,
            [nom, couleur, icone || null, numero_associe || null, is_active]
        );

        const paymentMethodId = result.insertId;

        await logActivity(
            req.user.id,
            'CREATION_MOYEN_PAIEMENT',
            `Création du moyen de paiement ${nom}`,
            req.ip,
            req.headers['user-agent']
        );

        const [paymentMethod] = await pool.execute(
            `SELECT 
                id, nom, couleur, icone, numero_associe, is_active,
                created_at, updated_at
            FROM moyens_paiement
            WHERE id = ?`,
            [paymentMethodId]
        );

        res.status(201).json({
            status: 'success',
            message: 'Moyen de paiement créé avec succès',
            data: {
                paymentMethod: paymentMethod[0]
            }
        });
    } catch (error) {
        next(error);
    }
};

// ============ MODIFIER UN MOYEN DE PAIEMENT ============
export const updatePaymentMethod = async (req, res, next) => {
    try {
        const { id } = req.params;
        const {
            nom,
            couleur,
            icone,
            numero_associe,
            is_active
        } = req.body;

        // Vérifier si le moyen de paiement existe
        const [existing] = await pool.execute(
            'SELECT id, nom FROM moyens_paiement WHERE id = ?',
            [id]
        );
        if (existing.length === 0) {
            throw new AppError('Moyen de paiement non trouvé', 404);
        }

        // Validation
        const errors = {};
        if (nom && nom.length < 2) {
            errors.nom = 'Le nom doit contenir au moins 2 caractères';
        }
        if (couleur && !/^#[0-9A-Fa-f]{6}$/.test(couleur)) {
            errors.couleur = 'La couleur doit être au format hexadécimal (#RRGGBB)';
        }

        if (Object.keys(errors).length > 0) {
            return res.status(400).json({
                status: 'fail',
                message: 'Données de validation invalides',
                errors
            });
        }

        // Vérifier les doublons de nom
        if (nom) {
            const [duplicate] = await pool.execute(
                'SELECT id FROM moyens_paiement WHERE nom = ? AND id != ?',
                [nom, id]
            );
            if (duplicate.length > 0) {
                throw new AppError('Un moyen de paiement avec ce nom existe déjà', 400);
            }
        }

        // Construction de la requête de mise à jour
        const updates = [];
        const values = [];

        if (nom) { updates.push('nom = ?'); values.push(nom); }
        if (couleur) { updates.push('couleur = ?'); values.push(couleur); }
        if (icone !== undefined) { updates.push('icone = ?'); values.push(icone); }
        if (numero_associe !== undefined) { updates.push('numero_associe = ?'); values.push(numero_associe); }
        if (is_active !== undefined) { updates.push('is_active = ?'); values.push(is_active); }

        if (updates.length === 0) {
            throw new AppError('Aucune donnée à mettre à jour', 400);
        }

        values.push(id);

        await pool.execute(
            `UPDATE moyens_paiement SET ${updates.join(', ')} WHERE id = ?`,
            values
        );

        await logActivity(
            req.user.id,
            'MODIFICATION_MOYEN_PAIEMENT',
            `Modification du moyen de paiement ID: ${id}`,
            req.ip,
            req.headers['user-agent']
        );

        const [paymentMethod] = await pool.execute(
            `SELECT 
                id, nom, couleur, icone, numero_associe, is_active,
                created_at, updated_at
            FROM moyens_paiement
            WHERE id = ?`,
            [id]
        );

        res.status(200).json({
            status: 'success',
            message: 'Moyen de paiement mis à jour avec succès',
            data: {
                paymentMethod: paymentMethod[0]
            }
        });
    } catch (error) {
        next(error);
    }
};

// ============ SUPPRIMER UN MOYEN DE PAIEMENT ============
export const deletePaymentMethod = async (req, res, next) => {
    try {
        const { id } = req.params;

        // Vérifier si le moyen de paiement existe
        const [existing] = await pool.execute(
            'SELECT id, nom FROM moyens_paiement WHERE id = ?',
            [id]
        );
        if (existing.length === 0) {
            throw new AppError('Moyen de paiement non trouvé', 404);
        }

        // Vérifier si le moyen de paiement est utilisé dans des contributions ou dépenses
        const [used] = await pool.execute(
            `SELECT 
                (SELECT COUNT(*) FROM contributions WHERE moyen_paiement_id = ?) AS contributions,
                (SELECT COUNT(*) FROM depenses WHERE moyen_paiement_id = ?) AS depenses`,
            [id, id]
        );

        if (used[0].contributions > 0 || used[0].depenses > 0) {
            // Désactiver au lieu de supprimer
            await pool.execute(
                'UPDATE moyens_paiement SET is_active = FALSE WHERE id = ?',
                [id]
            );

            await logActivity(
                req.user.id,
                'DESACTIVATION_MOYEN_PAIEMENT',
                `Désactivation du moyen de paiement ${existing[0].nom} (utilisé dans des enregistrements)`,
                req.ip,
                req.headers['user-agent']
            );

            return res.status(200).json({
                status: 'success',
                message: 'Le moyen de paiement a été désactivé car il est utilisé dans des enregistrements',
                data: {
                    type: 'desactivated'
                }
            });
        }

        // Suppression définitive
        await pool.execute(
            'DELETE FROM moyens_paiement WHERE id = ?',
            [id]
        );

        await logActivity(
            req.user.id,
            'SUPPRESSION_MOYEN_PAIEMENT',
            `Suppression du moyen de paiement ${existing[0].nom}`,
            req.ip,
            req.headers['user-agent']
        );

        res.status(200).json({
            status: 'success',
            message: 'Moyen de paiement supprimé avec succès'
        });
    } catch (error) {
        next(error);
    }
};

// ============ ACTIVER/DÉSACTIVER UN MOYEN DE PAIEMENT ============
export const togglePaymentMethodStatus = async (req, res, next) => {
    try {
        const { id } = req.params;
        const { action } = req.body; // 'activate' ou 'deactivate'

        const [existing] = await pool.execute(
            'SELECT id, nom, is_active FROM moyens_paiement WHERE id = ?',
            [id]
        );
        if (existing.length === 0) {
            throw new AppError('Moyen de paiement non trouvé', 404);
        }

        const newStatus = action === 'activate';

        if (existing[0].is_active === newStatus) {
            throw new AppError(
                `Le moyen de paiement est déjà ${newStatus ? 'actif' : 'inactif'}`,
                400
            );
        }

        await pool.execute(
            'UPDATE moyens_paiement SET is_active = ? WHERE id = ?',
            [newStatus, id]
        );

        await logActivity(
            req.user.id,
            `${newStatus ? 'ACTIVATION' : 'DESACTIVATION'}_MOYEN_PAIEMENT`,
            `${newStatus ? 'Activation' : 'Désactivation'} du moyen de paiement ${existing[0].nom}`,
            req.ip,
            req.headers['user-agent']
        );

        res.status(200).json({
            status: 'success',
            message: `Moyen de paiement ${newStatus ? 'activé' : 'désactivé'} avec succès`,
            data: {
                is_active: newStatus
            }
        });
    } catch (error) {
        next(error);
    }
};