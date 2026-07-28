import { pool } from '../config/db.js';
import { AppError } from '../utils/errors.js';

// ============ COLONNES AUTORISÉES POUR LE TRI ============
const SORTABLE_COLUMNS = ['date_action', 'action', 'user_id', 'ip_address'];
const SORT_ORDERS = ['ASC', 'DESC'];

// ============ LISTE DES ACTIVITÉS ============
export const getActivityLogs = async (req, res, next) => {
    try {
        const {
            page = 1,
            limit = 20,
            search = '',
            user_id = '',
            action = '',
            date_debut = '',
            date_fin = '',
            sort = 'date_action',
            order = 'DESC'
        } = req.query;

        // Validation / normalisation pagination
        const pageNum = Math.max(1, parseInt(page) || 1);
        const limitNum = Math.min(100, Math.max(1, parseInt(limit) || 20));
        const offset = (pageNum - 1) * limitNum;

        // Whitelist du tri
        const sortColumn = SORTABLE_COLUMNS.includes(sort) ? sort : 'date_action';
        const sortOrder = SORT_ORDERS.includes(String(order).toUpperCase())
            ? String(order).toUpperCase()
            : 'DESC';

        let whereConditions = [];
        let params = [];

        // Recherche
        const searchTerm = search.trim();
        if (searchTerm) {
            whereConditions.push(`
                (j.action LIKE ? OR 
                 j.description LIKE ? OR 
                 u.nom LIKE ? OR 
                 u.prenom LIKE ? OR 
                 u.email LIKE ?)
            `);
            const searchParam = `%${searchTerm}%`;
            params.push(searchParam, searchParam, searchParam, searchParam, searchParam);
        }

        // Filtre par utilisateur
        if (user_id) {
            whereConditions.push('j.user_id = ?');
            params.push(user_id);
        }

        // Filtre par action
        if (action) {
            whereConditions.push('j.action = ?');
            params.push(action);
        }

        // Filtre par date
        if (date_debut) {
            whereConditions.push('DATE(j.date_action) >= ?');
            params.push(date_debut);
        }
        if (date_fin) {
            whereConditions.push('DATE(j.date_action) <= ?');
            params.push(date_fin);
        }

        const whereClause = whereConditions.length > 0
            ? `WHERE ${whereConditions.join(' AND ')}`
            : '';

        // Récupérer le nombre total
        const countQuery = `
            SELECT COUNT(*) as total 
            FROM journal_activite j
            INNER JOIN users u ON j.user_id = u.id
            ${whereClause}
        `;
        const [countResult] = await pool.execute(countQuery, params);
        const total = countResult[0].total;

        // Récupérer les activités
        const query = `
            SELECT 
                j.id,
                j.action,
                j.description,
                j.ip_address,
                j.user_agent,
                j.date_action,
                u.id as user_id,
                u.nom as user_nom,
                u.prenom as user_prenom,
                u.email as user_email,
                u.photo as user_photo
            FROM journal_activite j
            INNER JOIN users u ON j.user_id = u.id
            ${whereClause}
            ORDER BY j.${sortColumn} ${sortOrder}
            LIMIT ? OFFSET ?
        `;

        const queryParams = [...params, limitNum, offset];
        const [logs] = await pool.query(query, queryParams);

        // Formater les dates
        const formattedLogs = logs.map(log => ({
            ...log,
            date_action_formatted: new Date(log.date_action).toLocaleString('fr-FR', {
                day: '2-digit',
                month: '2-digit',
                year: 'numeric',
                hour: '2-digit',
                minute: '2-digit',
                second: '2-digit'
            })
        }));

        res.status(200).json({
            status: 'success',
            data: {
                logs: formattedLogs,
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

// ============ OBTENIR LES TYPES D'ACTIONS ============
export const getActionTypes = async (req, res, next) => {
    try {
        const [actions] = await pool.execute(`
            SELECT DISTINCT action 
            FROM journal_activite 
            ORDER BY action ASC
        `);

        res.status(200).json({
            status: 'success',
            data: {
                actions: actions.map(a => a.action)
            }
        });
    } catch (error) {
        next(error);
    }
};

// ============ STATISTIQUES DU JOURNAL ============
export const getActivityStats = async (req, res, next) => {
    try {
        // Total des activités
        const [total] = await pool.execute(`
            SELECT COUNT(*) as total FROM journal_activite
        `);

        // Activités par action
        const [byAction] = await pool.execute(`
            SELECT 
                action,
                COUNT(*) as count,
                DATE_FORMAT(MAX(date_action), '%Y-%m-%d %H:%i:%s') as last_occurrence
            FROM journal_activite
            GROUP BY action
            ORDER BY count DESC
            LIMIT 10
        `);

        // Activités par jour (7 derniers jours)
        const [byDay] = await pool.execute(`
            SELECT 
                DATE(date_action) as date,
                COUNT(*) as count
            FROM journal_activite
            WHERE date_action >= DATE_SUB(CURDATE(), INTERVAL 7 DAY)
            GROUP BY DATE(date_action)
            ORDER BY date ASC
        `);

        // Activités par utilisateur (top 5)
        const [byUser] = await pool.execute(`
            SELECT 
                u.id,
                u.nom,
                u.prenom,
                u.email,
                COUNT(j.id) as count
            FROM journal_activite j
            INNER JOIN users u ON j.user_id = u.id
            GROUP BY u.id, u.nom, u.prenom, u.email
            ORDER BY count DESC
            LIMIT 5
        `);

        res.status(200).json({
            status: 'success',
            data: {
                total: parseInt(total[0].total) || 0,
                by_action: byAction,
                by_day: byDay,
                by_user: byUser
            }
        });
    } catch (error) {
        next(error);
    }
};