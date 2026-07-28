import { pool } from '../config/db.js';
import { AppError } from '../utils/errors.js';

// ============ COLONNES AUTORISÉES POUR LE TRI ============
// Whitelist obligatoire : `sort`/`order` viennent de req.query et sont
// interpolés directement dans la requête SQL (impossible de les passer
// en paramètre lié pour ORDER BY) => sans whitelist, injection SQL possible.
const SORTABLE_COLUMNS = ['nom', 'description', 'is_active', 'created_at', 'updated_at'];
const SORT_ORDERS = ['ASC', 'DESC'];

// ============ LOG ACTIVITY ============
const logActivity = async (userId, action, description, ipAddress, userAgent) => {
    await pool.execute(
        `INSERT INTO journal_activite (user_id, action, description, ip_address, user_agent) 
         VALUES (?, ?, ?, ?, ?)`,
        [userId, action, description, ipAddress, userAgent]
    );
};

// ============ LISTE DES CATÉGORIES ============
export const getCategories = async (req, res, next) => {
    try {
        const {
            page = 1,
            limit = 10,
            search = '',
            status = 'all',
            sort = 'nom',
            order = 'ASC'
        } = req.query;

        // Validation / normalisation pagination
        const pageNum = Math.max(1, parseInt(page) || 1);
        const limitNum = Math.min(100, Math.max(1, parseInt(limit) || 10)); // borne haute pour éviter les abus
        const offset = (pageNum - 1) * limitNum;

        // Whitelist du tri (sécurité : évite l'injection SQL sur ORDER BY)
        const sortColumn = SORTABLE_COLUMNS.includes(sort) ? sort : 'nom';
        const sortOrder = SORT_ORDERS.includes(String(order).toUpperCase())
            ? String(order).toUpperCase()
            : 'ASC';

        let whereConditions = [];
        let params = [];

        // Recherche
        const searchTerm = search.trim();
        if (searchTerm) {
            whereConditions.push('(nom LIKE ? OR description LIKE ?)');
            const searchParam = `%${searchTerm}%`;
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
        const countQuery = `SELECT COUNT(*) as total FROM categories_depenses ${whereClause}`;
        const [countResult] = await pool.execute(countQuery, params);
        const total = countResult[0].total;

        // Récupérer les catégories
        // NOTE: pool.query() (et non pool.execute()) car mysql2 gère mal
        // les paramètres LIMIT/OFFSET en requête préparée (execute) :
        // ils sont sérialisés en string, ce que MySQL rejette
        // (ER_WRONG_ARGUMENTS / Incorrect arguments to mysqld_stmt_execute).
        const query = `
            SELECT 
                id,
                nom,
                description,
                is_active,
                created_at,
                updated_at
            FROM categories_depenses
            ${whereClause}
            ORDER BY ${sortColumn} ${sortOrder}
            LIMIT ? OFFSET ?
        `;

        const queryParams = [...params, limitNum, offset];
        const [categories] = await pool.query(query, queryParams);

        res.status(200).json({
            status: 'success',
            data: {
                categories,
                pagination: {
                    page: pageNum,
                    limit: limitNum,
                    total,
                    totalPages: Math.ceil(total / limitNum)
                }
            }
        });
    } catch (error) {
        next(error);
    }
};

// ============ OBTENIR UNE CATÉGORIE PAR ID ============
export const getCategoryById = async (req, res, next) => {
    try {
        const { id } = req.params;

        if (!id || isNaN(parseInt(id))) {
            throw new AppError('Identifiant de catégorie invalide', 400);
        }

        const [categories] = await pool.execute(
            `SELECT 
                id,
                nom,
                description,
                is_active,
                created_at,
                updated_at
            FROM categories_depenses
            WHERE id = ?`,
            [id]
        );

        if (categories.length === 0) {
            throw new AppError('Catégorie non trouvée', 404);
        }

        res.status(200).json({
            status: 'success',
            data: {
                category: categories[0]
            }
        });
    } catch (error) {
        next(error);
    }
};

// ============ CRÉER UNE CATÉGORIE ============
export const createCategory = async (req, res, next) => {
    try {
        const {
            nom,
            description,
            is_active = true
        } = req.body;

        const nomTrimmed = (nom || '').trim();

        // Validation
        const errors = {};
        if (!nomTrimmed || nomTrimmed.length < 2) {
            errors.nom = 'Le nom doit contenir au moins 2 caractères';
        }
        if (nomTrimmed.length > 100) {
            errors.nom = 'Le nom ne doit pas dépasser 100 caractères';
        }
        if (description && description.length > 500) {
            errors.description = 'La description ne doit pas dépasser 500 caractères';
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
            'SELECT id FROM categories_depenses WHERE nom = ?',
            [nomTrimmed]
        );
        if (existing.length > 0) {
            throw new AppError('Une catégorie avec ce nom existe déjà', 400);
        }

        const [result] = await pool.execute(
            `INSERT INTO categories_depenses 
             (nom, description, is_active, created_by) 
             VALUES (?, ?, ?, ?)`,
            [nomTrimmed, description ? description.trim() : null, Boolean(is_active), req.user.id]
        );

        const categoryId = result.insertId;

        await logActivity(
            req.user.id,
            'CREATION_CATEGORIE',
            `Création de la catégorie "${nomTrimmed}"`,
            req.ip,
            req.headers['user-agent']
        );

        const [category] = await pool.execute(
            `SELECT 
                id, nom, description, is_active,
                created_at, updated_at
            FROM categories_depenses
            WHERE id = ?`,
            [categoryId]
        );

        res.status(201).json({
            status: 'success',
            message: 'Catégorie créée avec succès',
            data: {
                category: category[0]
            }
        });
    } catch (error) {
        next(error);
    }
};

// ============ MODIFIER UNE CATÉGORIE ============
export const updateCategory = async (req, res, next) => {
    try {
        const { id } = req.params;
        const {
            nom,
            description,
            is_active
        } = req.body;

        if (!id || isNaN(parseInt(id))) {
            throw new AppError('Identifiant de catégorie invalide', 400);
        }

        // Vérifier si la catégorie existe
        const [existing] = await pool.execute(
            'SELECT id, nom FROM categories_depenses WHERE id = ?',
            [id]
        );
        if (existing.length === 0) {
            throw new AppError('Catégorie non trouvée', 404);
        }

        const nomTrimmed = nom !== undefined ? nom.trim() : undefined;

        // Validation
        const errors = {};
        if (nomTrimmed !== undefined && nomTrimmed.length < 2) {
            errors.nom = 'Le nom doit contenir au moins 2 caractères';
        }
        if (nomTrimmed !== undefined && nomTrimmed.length > 100) {
            errors.nom = 'Le nom ne doit pas dépasser 100 caractères';
        }
        if (description && description.length > 500) {
            errors.description = 'La description ne doit pas dépasser 500 caractères';
        }

        if (Object.keys(errors).length > 0) {
            return res.status(400).json({
                status: 'fail',
                message: 'Données de validation invalides',
                errors
            });
        }

        // Vérifier les doublons de nom
        if (nomTrimmed) {
            const [duplicate] = await pool.execute(
                'SELECT id FROM categories_depenses WHERE nom = ? AND id != ?',
                [nomTrimmed, id]
            );
            if (duplicate.length > 0) {
                throw new AppError('Une catégorie avec ce nom existe déjà', 400);
            }
        }

        // Construction de la requête de mise à jour
        const updates = [];
        const values = [];

        if (nomTrimmed !== undefined) { updates.push('nom = ?'); values.push(nomTrimmed); }
        if (description !== undefined) { updates.push('description = ?'); values.push(description ? description.trim() : null); }
        if (is_active !== undefined) { updates.push('is_active = ?'); values.push(Boolean(is_active)); }

        if (updates.length === 0) {
            throw new AppError('Aucune donnée à mettre à jour', 400);
        }

        values.push(id);

        await pool.execute(
            `UPDATE categories_depenses SET ${updates.join(', ')} WHERE id = ?`,
            values
        );

        await logActivity(
            req.user.id,
            'MODIFICATION_CATEGORIE',
            `Modification de la catégorie ID: ${id}`,
            req.ip,
            req.headers['user-agent']
        );

        const [category] = await pool.execute(
            `SELECT 
                id, nom, description, is_active,
                created_at, updated_at
            FROM categories_depenses
            WHERE id = ?`,
            [id]
        );

        res.status(200).json({
            status: 'success',
            message: 'Catégorie mise à jour avec succès',
            data: {
                category: category[0]
            }
        });
    } catch (error) {
        next(error);
    }
};

// ============ SUPPRIMER UNE CATÉGORIE ============
export const deleteCategory = async (req, res, next) => {
    try {
        const { id } = req.params;

        if (!id || isNaN(parseInt(id))) {
            throw new AppError('Identifiant de catégorie invalide', 400);
        }

        // Vérifier si la catégorie existe
        const [existing] = await pool.execute(
            'SELECT id, nom FROM categories_depenses WHERE id = ?',
            [id]
        );
        if (existing.length === 0) {
            throw new AppError('Catégorie non trouvée', 404);
        }

        // Vérifier si la catégorie est utilisée dans des dépenses
        const [used] = await pool.execute(
            'SELECT COUNT(*) as count FROM depenses WHERE categorie_id = ?',
            [id]
        );

        if (used[0].count > 0) {
            // Désactiver au lieu de supprimer
            await pool.execute(
                'UPDATE categories_depenses SET is_active = FALSE WHERE id = ?',
                [id]
            );

            await logActivity(
                req.user.id,
                'DESACTIVATION_CATEGORIE',
                `Désactivation de la catégorie "${existing[0].nom}" (utilisée dans des dépenses)`,
                req.ip,
                req.headers['user-agent']
            );

            return res.status(200).json({
                status: 'success',
                message: 'La catégorie a été désactivée car elle est utilisée dans des dépenses',
                data: {
                    type: 'deactivated'
                }
            });
        }

        // Suppression définitive
        await pool.execute(
            'DELETE FROM categories_depenses WHERE id = ?',
            [id]
        );

        await logActivity(
            req.user.id,
            'SUPPRESSION_CATEGORIE',
            `Suppression de la catégorie "${existing[0].nom}"`,
            req.ip,
            req.headers['user-agent']
        );

        res.status(200).json({
            status: 'success',
            message: 'Catégorie supprimée avec succès',
            data: {
                type: 'deleted'
            }
        });
    } catch (error) {
        next(error);
    }
};

// ============ ACTIVER/DÉSACTIVER UNE CATÉGORIE ============
export const toggleCategoryStatus = async (req, res, next) => {
    try {
        const { id } = req.params;
        const { action } = req.body; // 'activate' ou 'deactivate'

        if (!id || isNaN(parseInt(id))) {
            throw new AppError('Identifiant de catégorie invalide', 400);
        }

        if (!['activate', 'deactivate'].includes(action)) {
            throw new AppError('Action invalide : utilisez "activate" ou "deactivate"', 400);
        }

        const [existing] = await pool.execute(
            'SELECT id, nom, is_active FROM categories_depenses WHERE id = ?',
            [id]
        );
        if (existing.length === 0) {
            throw new AppError('Catégorie non trouvée', 404);
        }

        const newStatus = action === 'activate';

        if (Boolean(existing[0].is_active) === newStatus) {
            throw new AppError(
                `La catégorie est déjà ${newStatus ? 'active' : 'inactive'}`,
                400
            );
        }

        await pool.execute(
            'UPDATE categories_depenses SET is_active = ? WHERE id = ?',
            [newStatus, id]
        );

        await logActivity(
            req.user.id,
            `${newStatus ? 'ACTIVATION' : 'DESACTIVATION'}_CATEGORIE`,
            `${newStatus ? 'Activation' : 'Désactivation'} de la catégorie "${existing[0].nom}"`,
            req.ip,
            req.headers['user-agent']
        );

        res.status(200).json({
            status: 'success',
            message: `Catégorie ${newStatus ? 'activée' : 'désactivée'} avec succès`,
            data: {
                is_active: newStatus
            }
        });
    } catch (error) {
        next(error);
    }
};

// ============ STATISTIQUES DES CATÉGORIES ============
export const getCategoryStats = async (req, res, next) => {
    try {
        const [stats] = await pool.execute(`
            SELECT 
                COUNT(*) as total_categories,
                SUM(CASE WHEN is_active = TRUE THEN 1 ELSE 0 END) as categories_actives,
                SUM(CASE WHEN is_active = FALSE THEN 1 ELSE 0 END) as categories_inactives,
                (SELECT COUNT(DISTINCT categorie_id) FROM depenses) as categories_utilisees
            FROM categories_depenses
        `);

        // Top 5 catégories les plus utilisées
        const [topCategories] = await pool.execute(`
            SELECT 
                c.id,
                c.nom,
                COUNT(d.id) as nombre_depenses,
                COALESCE(SUM(d.montant), 0) as total_depenses
            FROM categories_depenses c
            LEFT JOIN depenses d ON c.id = d.categorie_id
            WHERE c.is_active = TRUE
            GROUP BY c.id, c.nom
            ORDER BY nombre_depenses DESC
            LIMIT 5
        `);

        res.status(200).json({
            status: 'success',
            data: {
                stats: {
                    total_categories: parseInt(stats[0].total_categories) || 0,
                    categories_actives: parseInt(stats[0].categories_actives) || 0,
                    categories_inactives: parseInt(stats[0].categories_inactives) || 0,
                    categories_utilisees: parseInt(stats[0].categories_utilisees) || 0
                },
                top_categories: topCategories
            }
        });
    } catch (error) {
        next(error);
    }
};