import { pool } from '../config/db.js';
import { AppError } from '../utils/errors.js';

// ============ COLONNES AUTORISÉES POUR LE TRI ============
const SORTABLE_COLUMNS = ['montant', 'date_depense', 'description', 'created_at'];
const SORT_ORDERS = ['ASC', 'DESC'];

// ============ LOG ACTIVITY ============
const logActivity = async (userId, action, description, ipAddress, userAgent) => {
    await pool.execute(
        `INSERT INTO journal_activite (user_id, action, description, ip_address, user_agent) 
         VALUES (?, ?, ?, ?, ?)`,
        [userId, action, description, ipAddress, userAgent]
    );
};

// ============ LISTE DES DÉPENSES ============
export const getExpenses = async (req, res, next) => {
    try {
        const {
            page = 1,
            limit = 10,
            search = '',
            categorie_id = '',
            moyen_paiement_id = '',
            date_debut = '',
            date_fin = '',
            sort = 'date_depense',
            order = 'DESC'
        } = req.query;

        const pageNum = Math.max(1, parseInt(page) || 1);
        const limitNum = Math.min(100, Math.max(1, parseInt(limit) || 10));
        const offset = (pageNum - 1) * limitNum;

        const sortColumn = SORTABLE_COLUMNS.includes(sort) ? sort : 'date_depense';
        const sortOrder = SORT_ORDERS.includes(String(order).toUpperCase())
            ? String(order).toUpperCase()
            : 'DESC';

        let whereConditions = [];
        let params = [];

        // Recherche
        const searchTerm = search.trim();
        if (searchTerm) {
            whereConditions.push('(d.description LIKE ? OR d.reference LIKE ?)');
            const searchParam = `%${searchTerm}%`;
            params.push(searchParam, searchParam);
        }

        // Filtre par catégorie
        if (categorie_id) {
            whereConditions.push('d.categorie_id = ?');
            params.push(categorie_id);
        }

        // Filtre par moyen de paiement
        if (moyen_paiement_id) {
            whereConditions.push('d.moyen_paiement_id = ?');
            params.push(moyen_paiement_id);
        }

        // Filtre par date
        if (date_debut) {
            whereConditions.push('d.date_depense >= ?');
            params.push(date_debut);
        }
        if (date_fin) {
            whereConditions.push('d.date_depense <= ?');
            params.push(date_fin);
        }

        const whereClause = whereConditions.length > 0
            ? `WHERE ${whereConditions.join(' AND ')}`
            : '';

        // Récupérer le nombre total
        const countQuery = `
            SELECT COUNT(*) as total 
            FROM depenses d
            ${whereClause}
        `;
        const [countResult] = await pool.execute(countQuery, params);
        const total = countResult[0].total;

        // Récupérer les dépenses
        const query = `
            SELECT 
                d.id,
                d.montant,
                d.date_depense,
                d.description,
                d.created_at,
                d.updated_at,
                c.id as categorie_id,
                c.nom as categorie_nom,
                mp.id as moyen_paiement_id,
                mp.nom as moyen_paiement_nom,
                mp.couleur as moyen_paiement_couleur,
                u.id as createur_id,
                u.nom as createur_nom,
                u.prenom as createur_prenom
            FROM depenses d
            INNER JOIN categories_depenses c ON d.categorie_id = c.id
            INNER JOIN moyens_paiement mp ON d.moyen_paiement_id = mp.id
            LEFT JOIN users u ON d.created_by = u.id
            ${whereClause}
            ORDER BY d.${sortColumn} ${sortOrder}
            LIMIT ? OFFSET ?
        `;

        const queryParams = [...params, limitNum, offset];
        const [expenses] = await pool.query(query, queryParams);

        res.status(200).json({
            status: 'success',
            data: {
                expenses,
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

// ============ OBTENIR UNE DÉPENSE PAR ID ============
export const getExpenseById = async (req, res, next) => {
    try {
        const { id } = req.params;

        if (!id || isNaN(parseInt(id))) {
            throw new AppError('Identifiant de dépense invalide', 400);
        }

        const [expenses] = await pool.execute(
            `SELECT 
                d.id,
                d.montant,
                d.date_depense,
                d.description,
                d.created_at,
                d.updated_at,
                c.id as categorie_id,
                c.nom as categorie_nom,
                mp.id as moyen_paiement_id,
                mp.nom as moyen_paiement_nom,
                mp.couleur as moyen_paiement_couleur,
                u.id as createur_id,
                u.nom as createur_nom,
                u.prenom as createur_prenom
            FROM depenses d
            INNER JOIN categories_depenses c ON d.categorie_id = c.id
            INNER JOIN moyens_paiement mp ON d.moyen_paiement_id = mp.id
            LEFT JOIN users u ON d.created_by = u.id
            WHERE d.id = ?`,
            [id]
        );

        if (expenses.length === 0) {
            throw new AppError('Dépense non trouvée', 404);
        }

        res.status(200).json({
            status: 'success',
            data: {
                expense: expenses[0]
            }
        });
    } catch (error) {
        next(error);
    }
};

// ============ CRÉER UNE DÉPENSE ============
export const createExpense = async (req, res, next) => {
    try {
        const {
            montant,
            categorie_id,
            moyen_paiement_id,
            date_depense,
            description
        } = req.body;

        // Validation
        const errors = {};
        if (!montant || parseFloat(montant) <= 0) {
            errors.montant = 'Le montant doit être supérieur à 0';
        }
        if (!categorie_id) {
            errors.categorie_id = 'La catégorie est requise';
        }
        if (!moyen_paiement_id) {
            errors.moyen_paiement_id = 'Le moyen de paiement est requis';
        }
        if (!date_depense) {
            errors.date_depense = 'La date est requise';
        }
        if (!description || description.trim().length < 3) {
            errors.description = 'La description doit contenir au moins 3 caractères';
        }

        if (Object.keys(errors).length > 0) {
            return res.status(400).json({
                status: 'fail',
                message: 'Données de validation invalides',
                errors
            });
        }

        // Vérifier si la catégorie existe et est active
        const [category] = await pool.execute(
            'SELECT id, nom FROM categories_depenses WHERE id = ? AND is_active = TRUE',
            [categorie_id]
        );
        if (category.length === 0) {
            throw new AppError('Catégorie non trouvée ou inactive', 404);
        }

        // Vérifier si le moyen de paiement existe et est actif
        const [paymentMethod] = await pool.execute(
            'SELECT id, nom FROM moyens_paiement WHERE id = ? AND is_active = TRUE',
            [moyen_paiement_id]
        );
        if (paymentMethod.length === 0) {
            throw new AppError('Moyen de paiement non trouvé ou inactif', 404);
        }

        // Créer la dépense
        const [result] = await pool.execute(
            `INSERT INTO depenses 
             (montant, categorie_id, moyen_paiement_id, date_depense, description, created_by) 
             VALUES (?, ?, ?, ?, ?, ?)`,
            [
                parseFloat(montant),
                categorie_id,
                moyen_paiement_id,
                date_depense,
                description.trim(),
                req.user.id
            ]
        );

        const expenseId = result.insertId;

        // Journal d'activité
        await logActivity(
            req.user.id,
            'AJOUT_DEPENSE',
            `Ajout d'une dépense de ${montant} dans la catégorie "${category[0].nom}"`,
            req.ip,
            req.headers['user-agent']
        );

        // Récupérer la dépense créée
        const [expense] = await pool.execute(
            `SELECT 
                d.id,
                d.montant,
                d.date_depense,
                d.description,
                d.created_at,
                c.id as categorie_id,
                c.nom as categorie_nom,
                mp.id as moyen_paiement_id,
                mp.nom as moyen_paiement_nom,
                mp.couleur as moyen_paiement_couleur
            FROM depenses d
            INNER JOIN categories_depenses c ON d.categorie_id = c.id
            INNER JOIN moyens_paiement mp ON d.moyen_paiement_id = mp.id
            WHERE d.id = ?`,
            [expenseId]
        );

        res.status(201).json({
            status: 'success',
            message: 'Dépense enregistrée avec succès',
            data: {
                expense: expense[0]
            }
        });
    } catch (error) {
        next(error);
    }
};

// ============ MODIFIER UNE DÉPENSE ============
export const updateExpense = async (req, res, next) => {
    try {
        const { id } = req.params;
        const {
            montant,
            categorie_id,
            moyen_paiement_id,
            date_depense,
            description
        } = req.body;

        if (!id || isNaN(parseInt(id))) {
            throw new AppError('Identifiant de dépense invalide', 400);
        }

        // Vérifier si la dépense existe
        const [existing] = await pool.execute(
            'SELECT id FROM depenses WHERE id = ?',
            [id]
        );
        if (existing.length === 0) {
            throw new AppError('Dépense non trouvée', 404);
        }

        // Validation
        const errors = {};
        if (montant !== undefined && parseFloat(montant) <= 0) {
            errors.montant = 'Le montant doit être supérieur à 0';
        }
        if (categorie_id !== undefined && !categorie_id) {
            errors.categorie_id = 'La catégorie est requise';
        }
        if (moyen_paiement_id !== undefined && !moyen_paiement_id) {
            errors.moyen_paiement_id = 'Le moyen de paiement est requis';
        }
        if (date_depense !== undefined && !date_depense) {
            errors.date_depense = 'La date est requise';
        }
        if (description !== undefined && description.trim().length < 3) {
            errors.description = 'La description doit contenir au moins 3 caractères';
        }

        if (Object.keys(errors).length > 0) {
            return res.status(400).json({
                status: 'fail',
                message: 'Données de validation invalides',
                errors
            });
        }

        // Vérifier les relations si modifiées
        if (categorie_id) {
            const [category] = await pool.execute(
                'SELECT id FROM categories_depenses WHERE id = ? AND is_active = TRUE',
                [categorie_id]
            );
            if (category.length === 0) {
                throw new AppError('Catégorie non trouvée ou inactive', 404);
            }
        }

        if (moyen_paiement_id) {
            const [paymentMethod] = await pool.execute(
                'SELECT id FROM moyens_paiement WHERE id = ? AND is_active = TRUE',
                [moyen_paiement_id]
            );
            if (paymentMethod.length === 0) {
                throw new AppError('Moyen de paiement non trouvé ou inactif', 404);
            }
        }

        // Construction de la requête de mise à jour
        const updates = [];
        const values = [];

        if (montant !== undefined) { updates.push('montant = ?'); values.push(parseFloat(montant)); }
        if (categorie_id) { updates.push('categorie_id = ?'); values.push(categorie_id); }
        if (moyen_paiement_id) { updates.push('moyen_paiement_id = ?'); values.push(moyen_paiement_id); }
        if (date_depense) { updates.push('date_depense = ?'); values.push(date_depense); }
        if (description !== undefined) { updates.push('description = ?'); values.push(description.trim()); }

        if (updates.length === 0) {
            throw new AppError('Aucune donnée à mettre à jour', 400);
        }

        values.push(id);

        await pool.execute(
            `UPDATE depenses SET ${updates.join(', ')} WHERE id = ?`,
            values
        );

        await logActivity(
            req.user.id,
            'MODIFICATION_DEPENSE',
            `Modification de la dépense ID: ${id}`,
            req.ip,
            req.headers['user-agent']
        );

        const [expense] = await pool.execute(
            `SELECT 
                d.id,
                d.montant,
                d.date_depense,
                d.description,
                d.created_at,
                d.updated_at,
                c.id as categorie_id,
                c.nom as categorie_nom,
                mp.id as moyen_paiement_id,
                mp.nom as moyen_paiement_nom,
                mp.couleur as moyen_paiement_couleur
            FROM depenses d
            INNER JOIN categories_depenses c ON d.categorie_id = c.id
            INNER JOIN moyens_paiement mp ON d.moyen_paiement_id = mp.id
            WHERE d.id = ?`,
            [id]
        );

        res.status(200).json({
            status: 'success',
            message: 'Dépense mise à jour avec succès',
            data: {
                expense: expense[0]
            }
        });
    } catch (error) {
        next(error);
    }
};

// ============ SUPPRIMER UNE DÉPENSE ============
export const deleteExpense = async (req, res, next) => {
    try {
        const { id } = req.params;

        if (!id || isNaN(parseInt(id))) {
            throw new AppError('Identifiant de dépense invalide', 400);
        }

        const [existing] = await pool.execute(
            'SELECT id FROM depenses WHERE id = ?',
            [id]
        );
        if (existing.length === 0) {
            throw new AppError('Dépense non trouvée', 404);
        }

        await pool.execute(
            'DELETE FROM depenses WHERE id = ?',
            [id]
        );

        await logActivity(
            req.user.id,
            'SUPPRESSION_DEPENSE',
            `Suppression de la dépense ID: ${id}`,
            req.ip,
            req.headers['user-agent']
        );

        res.status(200).json({
            status: 'success',
            message: 'Dépense supprimée avec succès'
        });
    } catch (error) {
        next(error);
    }
};

// ============ STATISTIQUES DES DÉPENSES ============
export const getExpenseStats = async (req, res, next) => {
    try {
        const [stats] = await pool.execute(`
            SELECT 
                COUNT(*) as total_depenses,
                COALESCE(SUM(montant), 0) as total_montant,
                COALESCE(AVG(montant), 0) as moyenne_montant,
                MIN(montant) as min_montant,
                MAX(montant) as max_montant,
                (SELECT COUNT(DISTINCT categorie_id) FROM depenses) as categories_utilisees
            FROM depenses
        `);

        // Dépenses par mois
        const [monthlyStats] = await pool.execute(`
            SELECT 
                DATE_FORMAT(date_depense, '%Y-%m') as mois,
                COUNT(*) as nombre,
                COALESCE(SUM(montant), 0) as total
            FROM depenses
            WHERE date_depense >= DATE_SUB(CURDATE(), INTERVAL 12 MONTH)
            GROUP BY mois
            ORDER BY mois ASC
        `);

        // Top 5 catégories de dépenses
        const [topCategories] = await pool.execute(`
            SELECT 
                c.id,
                c.nom,
                COUNT(d.id) as nombre_depenses,
                COALESCE(SUM(d.montant), 0) as total_depenses
            FROM categories_depenses c
            INNER JOIN depenses d ON c.id = d.categorie_id
            GROUP BY c.id, c.nom
            ORDER BY total_depenses DESC
            LIMIT 5
        `);

        res.status(200).json({
            status: 'success',
            data: {
                stats: {
                    total_depenses: parseInt(stats[0].total_depenses) || 0,
                    total_montant: parseFloat(stats[0].total_montant) || 0,
                    moyenne_montant: parseFloat(stats[0].moyenne_montant) || 0,
                    min_montant: parseFloat(stats[0].min_montant) || 0,
                    max_montant: parseFloat(stats[0].max_montant) || 0,
                    categories_utilisees: parseInt(stats[0].categories_utilisees) || 0
                },
                monthly: monthlyStats,
                top_categories: topCategories
            }
        });
    } catch (error) {
        next(error);
    }
};