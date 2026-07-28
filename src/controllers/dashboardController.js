import { pool } from '../config/db.js';
import { AppError } from '../utils/errors.js';

// ============ STATISTIQUES GÉNÉRALES ============
export const getStats = async (req, res, next) => {
    try {
        // Récupérer les statistiques globales
        const [stats] = await pool.execute(`
            SELECT 
                (SELECT COUNT(*) FROM users WHERE is_active = TRUE) AS total_membres,
                (SELECT COUNT(*) FROM users WHERE is_admin = TRUE AND is_active = TRUE) AS total_administrateurs,
                (SELECT COUNT(*) FROM contributions) AS total_contributions,
                (SELECT COUNT(*) FROM depenses) AS total_depenses,
                (SELECT COALESCE(SUM(montant), 0) FROM contributions) AS somme_contributions,
                (SELECT COALESCE(SUM(montant), 0) FROM depenses) AS somme_depenses
        `);

        const capital = stats[0].somme_contributions - stats[0].somme_depenses;

        res.status(200).json({
            status: 'success',
            data: {
                // Champs alignés avec le frontend Dashboard.jsx
                total_members: parseInt(stats[0].total_membres) || 0,
                total_membres: parseInt(stats[0].total_membres) || 0,
                total_administrateurs: parseInt(stats[0].total_administrateurs) || 0,
                // Nombre de transactions
                nb_contributions: parseInt(stats[0].total_contributions) || 0,
                nb_depenses: parseInt(stats[0].total_depenses) || 0,
                // Montants (noms attendus par le frontend)
                total_contributions: parseFloat(stats[0].somme_contributions) || 0,
                total_expenses: parseFloat(stats[0].somme_depenses) || 0,
                // Anciens noms conservés pour rétro-compatibilité
                somme_contributions: parseFloat(stats[0].somme_contributions) || 0,
                somme_depenses: parseFloat(stats[0].somme_depenses) || 0,
                capital: parseFloat(capital) || 0
            }
        });
    } catch (error) {
        next(error);
    }
};

// ============ ÉVOLUTION MENSUELLE DES CONTRIBUTIONS ============
export const getContributionsMensuelles = async (req, res, next) => {
    try {
        const { months = 12 } = req.query;

        const [results] = await pool.execute(`
            SELECT 
                DATE_FORMAT(date_contribution, '%Y-%m') AS mois,
                YEAR(date_contribution) AS annee,
                MONTH(date_contribution) AS mois_numero,
                COUNT(*) AS nombre,
                COALESCE(SUM(montant), 0) AS total,
                COALESCE(AVG(montant), 0) AS moyenne
            FROM contributions
            WHERE date_contribution >= DATE_SUB(CURDATE(), INTERVAL ? MONTH)
            GROUP BY annee, mois_numero, mois
            ORDER BY annee ASC, mois_numero ASC
        `, [parseInt(months)]);

        // Formater les données pour le graphique
        const labels = results.map(r => {
            const date = new Date(r.annee, r.mois_numero - 1);
            return date.toLocaleString('fr-FR', { month: 'short', year: 'numeric' });
        });

        const data = results.map(r => ({
            mois: r.mois,
            total: parseFloat(r.total) || 0,
            nombre: parseInt(r.nombre) || 0,
            moyenne: parseFloat(r.moyenne) || 0
        }));

        res.status(200).json({
            status: 'success',
            data: {
                labels,
                data
            }
        });
    } catch (error) {
        next(error);
    }
};

// ============ ÉVOLUTION MENSUELLE DES DÉPENSES ============
export const getDepensesMensuelles = async (req, res, next) => {
    try {
        const { months = 12 } = req.query;

        const [results] = await pool.execute(`
            SELECT 
                DATE_FORMAT(date_depense, '%Y-%m') AS mois,
                YEAR(date_depense) AS annee,
                MONTH(date_depense) AS mois_numero,
                COUNT(*) AS nombre,
                COALESCE(SUM(montant), 0) AS total,
                COALESCE(AVG(montant), 0) AS moyenne
            FROM depenses
            WHERE date_depense >= DATE_SUB(CURDATE(), INTERVAL ? MONTH)
            GROUP BY annee, mois_numero, mois
            ORDER BY annee ASC, mois_numero ASC
        `, [parseInt(months)]);

        const labels = results.map(r => {
            const date = new Date(r.annee, r.mois_numero - 1);
            return date.toLocaleString('fr-FR', { month: 'short', year: 'numeric' });
        });

        const data = results.map(r => ({
            mois: r.mois,
            total: parseFloat(r.total) || 0,
            nombre: parseInt(r.nombre) || 0,
            moyenne: parseFloat(r.moyenne) || 0
        }));

        res.status(200).json({
            status: 'success',
            data: {
                labels,
                data
            }
        });
    } catch (error) {
        next(error);
    }
};

// ============ RÉPARTITION DES DÉPENSES PAR CATÉGORIE ============
export const getDepensesParCategorie = async (req, res, next) => {
    try {
        const [results] = await pool.execute(`
            SELECT 
                c.id AS categorie_id,
                c.nom AS categorie_nom,
                c.couleur,
                COUNT(d.id) AS nombre_depenses,
                COALESCE(SUM(d.montant), 0) AS total
            FROM categories_depenses c
            LEFT JOIN depenses d ON c.id = d.categorie_id
            WHERE c.is_active = TRUE OR c.id IN (SELECT DISTINCT categorie_id FROM depenses)
            GROUP BY c.id, c.nom, c.couleur
            HAVING total > 0
            ORDER BY total DESC
        `);

        const totalGeneral = results.reduce((sum, r) => sum + parseFloat(r.total), 0);

        const data = results.map(r => ({
            id: r.categorie_id,
            nom: r.categorie_nom,
            valeur: parseFloat(r.total) || 0,
            nombre: parseInt(r.nombre_depenses) || 0,
            couleur: r.couleur || '#6366f1',
            pourcentage: totalGeneral > 0 ? ((parseFloat(r.total) / totalGeneral) * 100) : 0
        }));

        res.status(200).json({
            status: 'success',
            data: {
                total: totalGeneral,
                categories: data
            }
        });
    } catch (error) {
        next(error);
    }
};

// ============ TOP CONTRIBUTEURS ============
export const getTopContributeurs = async (req, res, next) => {
    try {
        const { limit = 5 } = req.query;

        const [results] = await pool.execute(`
            SELECT 
                u.id,
                u.nom,
                u.prenom,
                u.email,
                u.photo,
                COUNT(c.id) AS nombre_contributions,
                COALESCE(SUM(c.montant), 0) AS total_contribue,
                MAX(c.date_contribution) AS derniere_contribution
            FROM users u
            LEFT JOIN contributions c ON u.id = c.user_id
            WHERE u.is_active = TRUE
            GROUP BY u.id, u.nom, u.prenom, u.email, u.photo
            HAVING total_contribue > 0
            ORDER BY total_contribue DESC
            LIMIT ?
        `, [parseInt(limit)]);

        const data = results.map(r => ({
            id: r.id,
            nom: r.nom,
            prenom: r.prenom,
            email: r.email,
            photo: r.photo,
            nombre_contributions: parseInt(r.nombre_contributions) || 0,
            total_contribue: parseFloat(r.total_contribue) || 0,
            derniere_contribution: r.derniere_contribution
        }));

        res.status(200).json({
            status: 'success',
            data
        });
    } catch (error) {
        next(error);
    }
};

// ============ STATISTIQUES DE L'ANNÉE EN COURS ============
export const getStatsAnnee = async (req, res, next) => {
    try {
        const [results] = await pool.execute(`
            SELECT 
                YEAR(CURRENT_DATE) AS annee,
                (SELECT COALESCE(SUM(montant), 0) FROM contributions WHERE YEAR(date_contribution) = YEAR(CURRENT_DATE)) AS contributions_annee,
                (SELECT COALESCE(SUM(montant), 0) FROM depenses WHERE YEAR(date_depense) = YEAR(CURRENT_DATE)) AS depenses_annee,
                (SELECT COALESCE(SUM(montant), 0) FROM contributions WHERE MONTH(date_contribution) = MONTH(CURRENT_DATE) AND YEAR(date_contribution) = YEAR(CURRENT_DATE)) AS contributions_mois,
                (SELECT COALESCE(SUM(montant), 0) FROM depenses WHERE MONTH(date_depense) = MONTH(CURRENT_DATE) AND YEAR(date_depense) = YEAR(CURRENT_DATE)) AS depenses_mois
        `);

        const data = results[0];

        res.status(200).json({
            status: 'success',
            data: {
                annee: parseInt(data.annee),
                contributions_annee: parseFloat(data.contributions_annee) || 0,
                depenses_annee: parseFloat(data.depenses_annee) || 0,
                contributions_mois: parseFloat(data.contributions_mois) || 0,
                depenses_mois: parseFloat(data.depenses_mois) || 0
            }
        });
    } catch (error) {
        next(error);
    }
};

// ============ DONNÉES COMPLÈTES DU TABLEAU DE BORD ============
export const getDashboardData = async (req, res, next) => {
    try {
        // Récupérer toutes les données en parallèle
        const [
            stats,
            contributionsMensuelles,
            depensesMensuelles,
            depensesParCategorie,
            topContributeurs,
            statsAnnee
        ] = await Promise.all([
            pool.execute(`
                SELECT 
                    (SELECT COUNT(*) FROM users WHERE is_active = TRUE) AS total_membres,
                    (SELECT COUNT(*) FROM users WHERE is_admin = TRUE AND is_active = TRUE) AS total_administrateurs,
                    (SELECT COUNT(*) FROM contributions) AS total_contributions,
                    (SELECT COUNT(*) FROM depenses) AS total_depenses,
                    (SELECT COALESCE(SUM(montant), 0) FROM contributions) AS somme_contributions,
                    (SELECT COALESCE(SUM(montant), 0) FROM depenses) AS somme_depenses
            `),
            pool.execute(`
                SELECT 
                    DATE_FORMAT(date_contribution, '%Y-%m') AS mois,
                    YEAR(date_contribution) AS annee,
                    MONTH(date_contribution) AS mois_numero,
                    COUNT(*) AS nombre,
                    COALESCE(SUM(montant), 0) AS total
                FROM contributions
                WHERE date_contribution >= DATE_SUB(CURDATE(), INTERVAL 12 MONTH)
                GROUP BY annee, mois_numero, mois
                ORDER BY annee ASC, mois_numero ASC
            `),
            pool.execute(`
                SELECT 
                    DATE_FORMAT(date_depense, '%Y-%m') AS mois,
                    YEAR(date_depense) AS annee,
                    MONTH(date_depense) AS mois_numero,
                    COUNT(*) AS nombre,
                    COALESCE(SUM(montant), 0) AS total
                FROM depenses
                WHERE date_depense >= DATE_SUB(CURDATE(), INTERVAL 12 MONTH)
                GROUP BY annee, mois_numero, mois
                ORDER BY annee ASC, mois_numero ASC
            `),
            pool.execute(`
                SELECT 
                    c.id AS categorie_id,
                    c.nom AS categorie_nom,
                    COUNT(d.id) AS nombre_depenses,
                    COALESCE(SUM(d.montant), 0) AS total
                FROM categories_depenses c
                LEFT JOIN depenses d ON c.id = d.categorie_id
                WHERE c.is_active = TRUE OR c.id IN (SELECT DISTINCT categorie_id FROM depenses)
                GROUP BY c.id, c.nom
                HAVING total > 0
                ORDER BY total DESC
                LIMIT 10
            `),
            pool.execute(`
                SELECT 
                    u.id,
                    u.nom,
                    u.prenom,
                    u.email,
                    u.photo,
                    COUNT(c.id) AS nombre_contributions,
                    COALESCE(SUM(c.montant), 0) AS total_contribue
                FROM users u
                LEFT JOIN contributions c ON u.id = c.user_id
                WHERE u.is_active = TRUE
                GROUP BY u.id, u.nom, u.prenom, u.email, u.photo
                HAVING total_contribue > 0
                ORDER BY total_contribue DESC
                LIMIT 5
            `),
            pool.execute(`
                SELECT 
                    (SELECT COALESCE(SUM(montant), 0) FROM contributions WHERE YEAR(date_contribution) = YEAR(CURRENT_DATE)) AS contributions_annee,
                    (SELECT COALESCE(SUM(montant), 0) FROM depenses WHERE YEAR(date_depense) = YEAR(CURRENT_DATE)) AS depenses_annee
            `)
        ]);

        // Formater les données
        const statsData = stats[0][0];
        const capital = statsData.somme_contributions - statsData.somme_depenses;

        // Contributions mensuelles
        const contribLabels = contributionsMensuelles[0].map(r => {
            const date = new Date(r.annee, r.mois_numero - 1);
            return date.toLocaleString('fr-FR', { month: 'short', year: 'numeric' });
        });
        const contribData = contributionsMensuelles[0].map(r => ({
            mois: r.mois,
            total: parseFloat(r.total) || 0,
            nombre: parseInt(r.nombre) || 0
        }));

        // Dépenses mensuelles
        const depLabels = depensesMensuelles[0].map(r => {
            const date = new Date(r.annee, r.mois_numero - 1);
            return date.toLocaleString('fr-FR', { month: 'short', year: 'numeric' });
        });
        const depData = depensesMensuelles[0].map(r => ({
            mois: r.mois,
            total: parseFloat(r.total) || 0,
            nombre: parseInt(r.nombre) || 0
        }));

        // Dépenses par catégorie
        const totalDepenses = depensesParCategorie[0].reduce((sum, r) => sum + parseFloat(r.total), 0);
        const categorieData = depensesParCategorie[0].map(r => ({
            id: r.categorie_id,
            nom: r.categorie_nom,
            valeur: parseFloat(r.total) || 0,
            nombre: parseInt(r.nombre_depenses) || 0,
            pourcentage: totalDepenses > 0 ? ((parseFloat(r.total) / totalDepenses) * 100) : 0
        }));

        // Top contributeurs
        const topData = topContributeurs[0].map(r => ({
            id: r.id,
            nom: r.nom,
            prenom: r.prenom,
            email: r.email,
            photo: r.photo,
            nombre_contributions: parseInt(r.nombre_contributions) || 0,
            total_contribue: parseFloat(r.total_contribue) || 0
        }));

        res.status(200).json({
            status: 'success',
            data: {
                stats: {
                    total_membres: parseInt(statsData.total_membres) || 0,
                    total_administrateurs: parseInt(statsData.total_administrateurs) || 0,
                    total_contributions: parseInt(statsData.total_contributions) || 0,
                    total_depenses: parseInt(statsData.total_depenses) || 0,
                    somme_contributions: parseFloat(statsData.somme_contributions) || 0,
                    somme_depenses: parseFloat(statsData.somme_depenses) || 0,
                    capital: parseFloat(capital) || 0
                },
                contributions_mensuelles: {
                    labels: contribLabels,
                    data: contribData
                },
                depenses_mensuelles: {
                    labels: depLabels,
                    data: depData
                },
                depenses_par_categorie: {
                    total: parseFloat(totalDepenses) || 0,
                    categories: categorieData
                },
                top_contributeurs: topData,
                stats_annee: {
                    contributions_annee: parseFloat(statsAnnee[0][0]?.contributions_annee) || 0,
                    depenses_annee: parseFloat(statsAnnee[0][0]?.depenses_annee) || 0
                }
            }
        });
    } catch (error) {
        next(error);
    }
};