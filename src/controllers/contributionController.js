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

// ============ NOTIFICATION ============
const createNotification = async (userId, type, message, createdBy) => {
    await pool.execute(
        `INSERT INTO notifications (user_id, type, message, created_by) 
         VALUES (?, ?, ?, ?)`,
        [userId, type, message, createdBy]
    );
};

// ============ LISTE DES CONTRIBUTIONS ============
export const getContributions = async (req, res, next) => {
    try {
        const {
            page = 1,
            limit = 10,
            search = '',
            membre_id = '',
            moyen_paiement_id = '',
            date_debut = '',
            date_fin = '',
            sort = 'date_contribution',
            order = 'DESC'
        } = req.query;

        const offset = (parseInt(page) - 1) * parseInt(limit);

        // Construction de la requête WHERE
        let whereConditions = [];
        let params = [];

        // Recherche
        if (search) {
            whereConditions.push(`
                (u.nom LIKE ? OR 
                 u.prenom LIKE ? OR 
                 u.email LIKE ? OR 
                 c.reference LIKE ? OR 
                 c.observation LIKE ?)
            `);
            const searchParam = `%${search}%`;
            params.push(searchParam, searchParam, searchParam, searchParam, searchParam);
        }

        // Filtre par membre
        if (membre_id) {
            whereConditions.push('c.user_id = ?');
            params.push(membre_id);
        }

        // Filtre par moyen de paiement
        if (moyen_paiement_id) {
            whereConditions.push('c.moyen_paiement_id = ?');
            params.push(moyen_paiement_id);
        }

        // Filtre par date
        if (date_debut) {
            whereConditions.push('c.date_contribution >= ?');
            params.push(date_debut);
        }
        if (date_fin) {
            whereConditions.push('c.date_contribution <= ?');
            params.push(date_fin);
        }

        const whereClause = whereConditions.length > 0
            ? `WHERE ${whereConditions.join(' AND ')}`
            : '';

        // Récupérer le nombre total
        const [countResult] = await pool.execute(
            `SELECT COUNT(*) as total 
             FROM contributions c
             INNER JOIN users u ON c.user_id = u.id
             ${whereClause}`,
            params
        );
        const total = countResult[0].total;

        // Récupérer les contributions
        const limitInt = parseInt(limit);
        const offsetInt = parseInt(offset);
        const [contributions] = await pool.execute(
            `SELECT 
                c.id,
                c.montant,
                c.date_contribution,
                c.reference,
                c.observation,
                c.created_at,
                c.updated_at,
                u.id as membre_id,
                u.nom as membre_nom,
                u.prenom as membre_prenom,
                u.email as membre_email,
                mp.id as moyen_paiement_id,
                mp.nom as moyen_paiement_nom,
                mp.couleur as moyen_paiement_couleur,
                createur.id as createur_id,
                createur.nom as createur_nom,
                createur.prenom as createur_prenom
            FROM contributions c
            INNER JOIN users u ON c.user_id = u.id
            INNER JOIN moyens_paiement mp ON c.moyen_paiement_id = mp.id
            LEFT JOIN users createur ON c.created_by = createur.id
            ${whereClause}
            ORDER BY c.${sort} ${order}
            LIMIT ${limitInt} OFFSET ${offsetInt}`,
            params
        );

        res.status(200).json({
            status: 'success',
            data: {
                contributions,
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

// ============ OBTENIR UNE CONTRIBUTION PAR ID ============
export const getContributionById = async (req, res, next) => {
    try {
        const { id } = req.params;

        const [contributions] = await pool.execute(
            `SELECT 
                c.id,
                c.montant,
                c.date_contribution,
                c.reference,
                c.observation,
                c.created_at,
                c.updated_at,
                u.id as membre_id,
                u.nom as membre_nom,
                u.prenom as membre_prenom,
                u.email as membre_email,
                mp.id as moyen_paiement_id,
                mp.nom as moyen_paiement_nom,
                mp.couleur as moyen_paiement_couleur,
                createur.id as createur_id,
                createur.nom as createur_nom,
                createur.prenom as createur_prenom
            FROM contributions c
            INNER JOIN users u ON c.user_id = u.id
            INNER JOIN moyens_paiement mp ON c.moyen_paiement_id = mp.id
            LEFT JOIN users createur ON c.created_by = createur.id
            WHERE c.id = ?`,
            [id]
        );

        if (contributions.length === 0) {
            throw new AppError('Contribution non trouvée', 404);
        }

        res.status(200).json({
            status: 'success',
            data: {
                contribution: contributions[0]
            }
        });
    } catch (error) {
        next(error);
    }
};

// ============ CRÉER UNE CONTRIBUTION ============
export const createContribution = async (req, res, next) => {
    try {
        const {
            membre_id,
            montant,
            date_contribution,
            moyen_paiement_id,
            reference,
            observation
        } = req.body;

        // Validation
        const errors = {};
        if (!membre_id) errors.membre_id = 'Le membre est requis';
        if (!montant || montant <= 0) errors.montant = 'Le montant doit être supérieur à 0';
        if (!date_contribution) errors.date_contribution = 'La date est requise';
        if (!moyen_paiement_id) errors.moyen_paiement_id = 'Le moyen de paiement est requis';

        if (Object.keys(errors).length > 0) {
            return res.status(400).json({
                status: 'fail',
                message: 'Données de validation invalides',
                errors
            });
        }

        // Vérifier si le membre existe
        const [member] = await pool.execute(
            'SELECT id, nom, prenom FROM users WHERE id = ? AND is_active = TRUE',
            [membre_id]
        );
        if (member.length === 0) {
            throw new AppError('Membre non trouvé ou inactif', 404);
        }

        // Vérifier si le moyen de paiement existe et est actif
        const [moyenPaiement] = await pool.execute(
            'SELECT id, nom FROM moyens_paiement WHERE id = ? AND is_active = TRUE',
            [moyen_paiement_id]
        );
        if (moyenPaiement.length === 0) {
            throw new AppError('Moyen de paiement non trouvé ou inactif', 404);
        }

        // Créer la contribution
        const [result] = await pool.execute(
            `INSERT INTO contributions 
             (user_id, montant, date_contribution, moyen_paiement_id, reference, observation, created_by) 
             VALUES (?, ?, ?, ?, ?, ?, ?)`,
            [membre_id, montant, date_contribution, moyen_paiement_id, reference || null, observation || null, req.user.id]
        );

        const contributionId = result.insertId;

        // Journal d'activité
        await logActivity(
            req.user.id,
            'AJOUT_CONTRIBUTION',
            `Ajout d'une contribution de ${montant} pour ${member[0].prenom} ${member[0].nom}`,
            req.ip,
            req.headers['user-agent']
        );

        // Notification au membre
        await createNotification(
            membre_id,
            'contribution',
            `Une nouvelle contribution de ${montant} a été enregistrée pour vous.`,
            req.user.id
        );

        // Récupérer la contribution créée
        const [contribution] = await pool.execute(
            `SELECT 
                c.id,
                c.montant,
                c.date_contribution,
                c.reference,
                c.observation,
                c.created_at,
                u.id as membre_id,
                u.nom as membre_nom,
                u.prenom as membre_prenom,
                mp.id as moyen_paiement_id,
                mp.nom as moyen_paiement_nom,
                mp.couleur as moyen_paiement_couleur
            FROM contributions c
            INNER JOIN users u ON c.user_id = u.id
            INNER JOIN moyens_paiement mp ON c.moyen_paiement_id = mp.id
            WHERE c.id = ?`,
            [contributionId]
        );

        res.status(201).json({
            status: 'success',
            message: 'Contribution enregistrée avec succès',
            data: {
                contribution: contribution[0]
            }
        });
    } catch (error) {
        next(error);
    }
};

// ============ MODIFIER UNE CONTRIBUTION ============
export const updateContribution = async (req, res, next) => {
    try {
        const { id } = req.params;
        const {
            membre_id,
            montant,
            date_contribution,
            moyen_paiement_id,
            reference,
            observation
        } = req.body;

        // Vérifier si la contribution existe
        const [existing] = await pool.execute(
            'SELECT id, user_id, montant FROM contributions WHERE id = ?',
            [id]
        );
        if (existing.length === 0) {
            throw new AppError('Contribution non trouvée', 404);
        }

        // Validation
        const errors = {};
        if (!membre_id) errors.membre_id = 'Le membre est requis';
        if (!montant || montant <= 0) errors.montant = 'Le montant doit être supérieur à 0';
        if (!date_contribution) errors.date_contribution = 'La date est requise';
        if (!moyen_paiement_id) errors.moyen_paiement_id = 'Le moyen de paiement est requis';

        if (Object.keys(errors).length > 0) {
            return res.status(400).json({
                status: 'fail',
                message: 'Données de validation invalides',
                errors
            });
        }

        // Vérifier si le membre existe
        if (membre_id !== existing[0].user_id) {
            const [member] = await pool.execute(
                'SELECT id, nom, prenom FROM users WHERE id = ? AND is_active = TRUE',
                [membre_id]
            );
            if (member.length === 0) {
                throw new AppError('Membre non trouvé ou inactif', 404);
            }
        }

        // Vérifier si le moyen de paiement existe et est actif
        const [moyenPaiement] = await pool.execute(
            'SELECT id, nom FROM moyens_paiement WHERE id = ? AND is_active = TRUE',
            [moyen_paiement_id]
        );
        if (moyenPaiement.length === 0) {
            throw new AppError('Moyen de paiement non trouvé ou inactif', 404);
        }

        // Mettre à jour
        await pool.execute(
            `UPDATE contributions 
             SET user_id = ?, montant = ?, date_contribution = ?, moyen_paiement_id = ?, 
                 reference = ?, observation = ?
             WHERE id = ?`,
            [membre_id, montant, date_contribution, moyen_paiement_id, reference || null, observation || null, id]
        );

        // Journal d'activité
        await logActivity(
            req.user.id,
            'MODIFICATION_CONTRIBUTION',
            `Modification de la contribution ID: ${id}`,
            req.ip,
            req.headers['user-agent']
        );

        // Récupérer la contribution mise à jour
        const [contribution] = await pool.execute(
            `SELECT 
                c.id,
                c.montant,
                c.date_contribution,
                c.reference,
                c.observation,
                c.created_at,
                c.updated_at,
                u.id as membre_id,
                u.nom as membre_nom,
                u.prenom as membre_prenom,
                mp.id as moyen_paiement_id,
                mp.nom as moyen_paiement_nom,
                mp.couleur as moyen_paiement_couleur
            FROM contributions c
            INNER JOIN users u ON c.user_id = u.id
            INNER JOIN moyens_paiement mp ON c.moyen_paiement_id = mp.id
            WHERE c.id = ?`,
            [id]
        );

        res.status(200).json({
            status: 'success',
            message: 'Contribution mise à jour avec succès',
            data: {
                contribution: contribution[0]
            }
        });
    } catch (error) {
        next(error);
    }
};

// ============ SUPPRIMER UNE CONTRIBUTION ============
export const deleteContribution = async (req, res, next) => {
    try {
        const { id } = req.params;

        // Vérifier si la contribution existe et récupérer les infos pour le journal
        const [existing] = await pool.execute(
            `SELECT c.id, c.montant, u.nom, u.prenom 
             FROM contributions c
             INNER JOIN users u ON c.user_id = u.id
             WHERE c.id = ?`,
            [id]
        );
        if (existing.length === 0) {
            throw new AppError('Contribution non trouvée', 404);
        }

        // Supprimer
        await pool.execute(
            'DELETE FROM contributions WHERE id = ?',
            [id]
        );

        // Journal d'activité
        await logActivity(
            req.user.id,
            'SUPPRESSION_CONTRIBUTION',
            `Suppression de la contribution de ${existing[0].montant} pour ${existing[0].prenom} ${existing[0].nom}`,
            req.ip,
            req.headers['user-agent']
        );

        res.status(200).json({
            status: 'success',
            message: 'Contribution supprimée avec succès'
        });
    } catch (error) {
        next(error);
    }
};

// ============ STATISTIQUES DES CONTRIBUTIONS ============
export const getContributionStats = async (req, res, next) => {
    try {
        const [stats] = await pool.execute(`
            SELECT 
                COUNT(*) as total_contributions,
                COALESCE(SUM(montant), 0) as total_montant,
                COALESCE(AVG(montant), 0) as moyenne_montant,
                MIN(montant) as min_montant,
                MAX(montant) as max_montant,
                (SELECT COUNT(DISTINCT user_id) FROM contributions) as membres_ayant_contribue
            FROM contributions
        `);

        // Contributions par mois
        const [monthlyStats] = await pool.execute(`
            SELECT 
                DATE_FORMAT(date_contribution, '%Y-%m') as mois,
                COUNT(*) as nombre,
                COALESCE(SUM(montant), 0) as total
            FROM contributions
            WHERE date_contribution >= DATE_SUB(CURDATE(), INTERVAL 12 MONTH)
            GROUP BY mois
            ORDER BY mois ASC
        `);

        // Top 5 membres contributeurs
        const [topMembers] = await pool.execute(`
            SELECT 
                u.id,
                u.nom,
                u.prenom,
                COUNT(c.id) as nombre_contributions,
                COALESCE(SUM(c.montant), 0) as total_contribue
            FROM users u
            INNER JOIN contributions c ON u.id = c.user_id
            GROUP BY u.id, u.nom, u.prenom
            ORDER BY total_contribue DESC
            LIMIT 5
        `);

        res.status(200).json({
            status: 'success',
            data: {
                stats: {
                    total_contributions: parseInt(stats[0].total_contributions) || 0,
                    total_montant: parseFloat(stats[0].total_montant) || 0,
                    moyenne_montant: parseFloat(stats[0].moyenne_montant) || 0,
                    min_montant: parseFloat(stats[0].min_montant) || 0,
                    max_montant: parseFloat(stats[0].max_montant) || 0,
                    membres_ayant_contribue: parseInt(stats[0].membres_ayant_contribue) || 0
                },
                monthly: monthlyStats,
                top_members: topMembers
            }
        });
    } catch (error) {
        next(error);
    }
};