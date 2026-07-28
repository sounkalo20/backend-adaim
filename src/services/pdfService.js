import PDFDocument from 'pdfkit';
import { pool } from '../config/db.js';
import { AppError } from '../utils/errors.js';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { dirname } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// Créer le dossier d'exports s'il n'existe pas
const exportDir = path.join(__dirname, '../../exports');
if (!fs.existsSync(exportDir)) {
    fs.mkdirSync(exportDir, { recursive: true });
}

// ============ UTILITAIRES ============

// Montant brut sans formatage localisé ni symbole monétaire
const formatAmount = (amount) => {
    const val = parseFloat(amount) || 0;
    return val % 1 === 0 ? String(Math.round(val)) : val.toFixed(2);
};

const formatDate = (date) => {
    if (!date) return '-';
    return new Date(date).toLocaleDateString('fr-FR', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric'
    });
};

const formatDateTime = (date) => {
    if (!date) return '-';
    return new Date(date).toLocaleString('fr-FR', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
    });
};

// ============ RENDU DE TABLEAU AVEC HAUTEUR DYNAMIQUE ============
/**
 * Dessine une ligne de tableau avec hauteur calculée dynamiquement.
 * @param {PDFDocument} doc
 * @param {Array} cells - Valeurs des cellules
 * @param {Array} colWidths - Largeurs des colonnes
 * @param {number} x0 - Position X de départ
 * @param {number} y - Position Y courante
 * @param {string} font - Police à utiliser
 * @param {number} fontSize - Taille de police
 * @param {boolean} isHeader - True pour les en-têtes
 * @returns {number} - Nouvelle position Y après la ligne
 */
const drawTableRow = (doc, cells, colWidths, x0, y, font, fontSize, isHeader = false) => {
    const PADDING = 4;
    const MIN_ROW_HEIGHT = 18;

    doc.font(font).fontSize(fontSize);

    // Calculer la hauteur maximale de la ligne
    let maxHeight = MIN_ROW_HEIGHT;
    let x = x0;
    cells.forEach((cell, i) => {
        const cellHeight = doc.heightOfString(String(cell || '-'), {
            width: colWidths[i] - PADDING,
            lineGap: 2
        });
        if (cellHeight + PADDING * 2 > maxHeight) {
            maxHeight = cellHeight + PADDING * 2;
        }
        x += colWidths[i];
    });

    // Fond coloré pour les en-têtes
    if (isHeader) {
        x = x0;
        const totalWidth = colWidths.reduce((a, b) => a + b, 0);
        doc.rect(x, y, totalWidth, maxHeight).fill('#f1f5f9').fillColor('#334155');
    } else {
        doc.fillColor('#1a1a2e');
    }

    // Dessiner le contenu des cellules
    doc.font(font).fontSize(fontSize).fillColor(isHeader ? '#334155' : '#1a1a2e');
    x = x0;
    cells.forEach((cell, i) => {
        doc.text(String(cell || '-'), x + PADDING, y + PADDING, {
            width: colWidths[i] - PADDING * 2,
            lineGap: 2,
            ellipsis: true
        });
        x += colWidths[i];
    });

    // Ligne de séparation en bas
    const totalWidth = colWidths.reduce((a, b) => a + b, 0);
    doc.moveTo(x0, y + maxHeight)
        .lineTo(x0 + totalWidth, y + maxHeight)
        .stroke(isHeader ? '#334155' : '#e2e8f0');

    return y + maxHeight;
};

/**
 * Gère l'ajout de page et le réaffichage des en-têtes si nécessaire.
 */
const ensurePageSpace = (doc, y, neededHeight, headers, colWidths, x0, fontSize) => {
    if (y + neededHeight > doc.page.height - 60) {
        doc.addPage();
        y = 50;
        y = drawTableRow(doc, headers, colWidths, x0, y, 'Helvetica-Bold', fontSize, true);
    }
    return y;
};

// ============ EXPORT DES MEMBRES ============
export const exportMembersPDF = async (req, res, next) => {
    try {
        const { search = '', role = 'all', status = 'all' } = req.query;

        let whereConditions = [];
        let params = [];

        if (search) {
            whereConditions.push('(nom LIKE ? OR prenom LIKE ? OR email LIKE ? OR telephone LIKE ?)');
            const searchParam = `%${search}%`;
            params.push(searchParam, searchParam, searchParam, searchParam);
        }

        if (role === 'admin') {
            whereConditions.push('is_admin = TRUE');
        } else if (role === 'member') {
            whereConditions.push('is_admin = FALSE');
        }

        if (status === 'active') {
            whereConditions.push('is_active = TRUE');
        } else if (status === 'inactive') {
            whereConditions.push('is_active = FALSE');
        }

        const whereClause = whereConditions.length > 0
            ? `WHERE ${whereConditions.join(' AND ')}`
            : '';

        const [members] = await pool.execute(`
            SELECT 
                id, nom, prenom, email, telephone, adresse, job,
                is_admin, is_active, date_inscription
            FROM users
            ${whereClause}
            ORDER BY nom, prenom
        `, params.length ? params : undefined);

        if (members.length === 0) {
            throw new AppError('Aucun membre à exporter', 404);
        }

        const doc = new PDFDocument({
            size: 'A4',
            margin: 50,
            info: {
                Title: 'Liste des Membres - ADAIM',
                Author: 'ADAIM',
                Subject: 'Export des membres'
            }
        });

        const filename = `membres_${Date.now()}.pdf`;
        const filePath = path.join(exportDir, filename);

        // En-tête
        doc.fontSize(20).fillColor('#1a1a2e')
            .text('ADAIM - Liste des Membres', 50, 50)
            .fontSize(10).fillColor('#666')
            .text(`Généré le ${formatDateTime(new Date())}`, 50, 75)
            .moveDown();

        // Statistiques
        const total = members.length;
        const admins = members.filter(m => m.is_admin).length;
        const actifs = members.filter(m => m.is_active).length;

        doc.fontSize(9).fillColor('#444')
            .text(`Total: ${total} membres`, 50, 110)
            .text(`Administrateurs: ${admins}`, 200, 110)
            .text(`Membres actifs: ${actifs}`, 350, 110);

        // Tableau
        const X0 = 50;
        const colWidths = [25, 75, 75, 140, 85, 45, 45];
        const headers = ['#', 'Nom', 'Prénom', 'Email', 'Téléphone', 'Rôle', 'Statut'];
        const FONT_SIZE = 8;

        let y = 140;
        y = drawTableRow(doc, headers, colWidths, X0, y, 'Helvetica-Bold', FONT_SIZE, true);

        members.forEach((member, index) => {
            const row = [
                index + 1,
                member.nom || '-',
                member.prenom || '-',
                member.email || '-',
                member.telephone || '-',
                member.is_admin ? 'Admin' : 'Membre',
                member.is_active ? 'Actif' : 'Inactif'
            ];
            y = ensurePageSpace(doc, y, 30, headers, colWidths, X0, FONT_SIZE);
            y = drawTableRow(doc, row, colWidths, X0, y, 'Helvetica', FONT_SIZE);
        });

        // Pied de page
        doc.fontSize(8).fillColor('#999')
            .text(`ADAIM | Tous droits réservés`, 50, doc.page.height - 30, { align: 'center' });

        const writeStream = fs.createWriteStream(filePath);
        doc.pipe(writeStream);

        await new Promise((resolve, reject) => {
            writeStream.on('finish', resolve);
            writeStream.on('error', reject);
            doc.end();
        });

        res.download(filePath, filename, (err) => {
            if (err) console.error('Erreur de téléchargement:', err);
            fs.unlink(filePath, () => { });
        });

    } catch (error) {
        next(error);
    }
};

// ============ EXPORT DES CONTRIBUTIONS ============
export const exportContributionsPDF = async (req, res, next) => {
    try {
        const { search = '', date_debut = '', date_fin = '' } = req.query;

        let whereConditions = [];
        let params = [];

        if (search) {
            whereConditions.push('(u.nom LIKE ? OR u.prenom LIKE ? OR c.reference LIKE ?)');
            const searchParam = `%${search}%`;
            params.push(searchParam, searchParam, searchParam);
        }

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

        const queryParams = params.length ? params : undefined;
        const [contributions] = await pool.execute(`
            SELECT 
                c.id, c.montant, c.date_contribution, c.reference, c.observation,
                u.nom as membre_nom, u.prenom as membre_prenom, u.telephone as membre_telephone,
                mp.nom as moyen_paiement,
                createur.nom as createur_nom, createur.prenom as createur_prenom
            FROM contributions c
            INNER JOIN users u ON c.user_id = u.id
            INNER JOIN moyens_paiement mp ON c.moyen_paiement_id = mp.id
            LEFT JOIN users createur ON c.created_by = createur.id
            ${whereClause}
            ORDER BY c.date_contribution DESC
        `, queryParams);

        if (contributions.length === 0) {
            throw new AppError('Aucune contribution à exporter', 404);
        }

        const totalMontant = contributions.reduce((sum, c) => sum + parseFloat(c.montant), 0);

        const doc = new PDFDocument({ size: 'A4', margin: 50 });
        const filename = `contributions_${Date.now()}.pdf`;
        const filePath = path.join(exportDir, filename);

        // En-tête
        doc.fontSize(20).fillColor('#1a1a2e')
            .text('ADAIM - Liste des Contributions', 50, 50)
            .fontSize(10).fillColor('#666')
            .text(`Généré le ${formatDateTime(new Date())}`, 50, 75);

        doc.fontSize(9).fillColor('#444')
            .text(`Total: ${contributions.length} contributions`, 50, 110)
            .text(`Montant total: ${formatAmount(totalMontant)}`, 250, 110);

        // Tableau
        const X0 = 50;
        const colWidths = [25, 130, 70, 65, 80, 75];
        const headers = ['#', 'Membre', 'Montant', 'Date', 'Moyen', 'Créé par'];
        const FONT_SIZE = 8;

        let y = 140;
        y = drawTableRow(doc, headers, colWidths, X0, y, 'Helvetica-Bold', FONT_SIZE, true);

        contributions.forEach((contribution, index) => {
            const row = [
                index + 1,
                `${contribution.membre_prenom} ${contribution.membre_nom}`,
                formatAmount(contribution.montant),
                formatDate(contribution.date_contribution),
                contribution.moyen_paiement || '-',
                contribution.createur_prenom
                    ? `${contribution.createur_prenom} ${contribution.createur_nom}`
                    : '-'
            ];
            y = ensurePageSpace(doc, y, 30, headers, colWidths, X0, FONT_SIZE);
            y = drawTableRow(doc, row, colWidths, X0, y, 'Helvetica', FONT_SIZE);
        });

        // Total final
        y += 8;
        doc.fontSize(9).fillColor('#1a1a2e').font('Helvetica-Bold')
            .text(`TOTAL : ${formatAmount(totalMontant)}`, X0, y);

        // Pied de page
        doc.fontSize(8).fillColor('#999')
            .text(`ADAIM | Tous droits réservés`, 50, doc.page.height - 30, { align: 'center' });

        const writeStream = fs.createWriteStream(filePath);
        doc.pipe(writeStream);

        await new Promise((resolve, reject) => {
            writeStream.on('finish', resolve);
            writeStream.on('error', reject);
            doc.end();
        });

        res.download(filePath, filename, (err) => {
            if (err) console.error('Erreur de téléchargement:', err);
            fs.unlink(filePath, () => { });
        });

    } catch (error) {
        next(error);
    }
};

// ============ EXPORT DES DÉPENSES ============
export const exportExpensesPDF = async (req, res, next) => {
    try {
        const { search = '', date_debut = '', date_fin = '' } = req.query;

        let whereConditions = [];
        let params = [];

        if (search) {
            whereConditions.push('(d.description LIKE ? OR d.reference LIKE ?)');
            const searchParam = `%${search}%`;
            params.push(searchParam, searchParam);
        }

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

        const queryParams = params.length ? params : undefined;
        const [expenses] = await pool.execute(`
            SELECT 
                d.id, d.montant, d.date_depense, d.description,
                c.nom as categorie_nom,
                mp.nom as moyen_paiement,
                u.nom as createur_nom, u.prenom as createur_prenom
            FROM depenses d
            INNER JOIN categories_depenses c ON d.categorie_id = c.id
            INNER JOIN moyens_paiement mp ON d.moyen_paiement_id = mp.id
            LEFT JOIN users u ON d.created_by = u.id
            ${whereClause}
            ORDER BY d.date_depense DESC
        `, queryParams);

        if (expenses.length === 0) {
            throw new AppError('Aucune dépense à exporter', 404);
        }

        const totalMontant = expenses.reduce((sum, e) => sum + parseFloat(e.montant), 0);

        const doc = new PDFDocument({ size: 'A4', margin: 50 });
        const filename = `depenses_${Date.now()}.pdf`;
        const filePath = path.join(exportDir, filename);

        // En-tête
        doc.fontSize(20).fillColor('#1a1a2e')
            .text('ADAIM - Liste des Dépenses', 50, 50)
            .fontSize(10).fillColor('#666')
            .text(`Généré le ${formatDateTime(new Date())}`, 50, 75);

        doc.fontSize(9).fillColor('#444')
            .text(`Total: ${expenses.length} dépenses`, 50, 110)
            .text(`Montant total: ${formatAmount(totalMontant)}`, 250, 110);

        // Tableau
        const X0 = 50;
        const colWidths = [25, 165, 60, 80, 65, 60];
        const headers = ['#', 'Description', 'Montant', 'Catégorie', 'Date', 'Créé par'];
        const FONT_SIZE = 8;

        let y = 140;
        y = drawTableRow(doc, headers, colWidths, X0, y, 'Helvetica-Bold', FONT_SIZE, true);

        expenses.forEach((expense, index) => {
            const row = [
                index + 1,
                expense.description || '-',
                formatAmount(expense.montant),
                expense.categorie_nom || '-',
                formatDate(expense.date_depense),
                expense.createur_prenom
                    ? `${expense.createur_prenom} ${expense.createur_nom}`
                    : '-'
            ];
            y = ensurePageSpace(doc, y, 30, headers, colWidths, X0, FONT_SIZE);
            y = drawTableRow(doc, row, colWidths, X0, y, 'Helvetica', FONT_SIZE);
        });

        // Total final
        y += 8;
        doc.fontSize(9).fillColor('#1a1a2e').font('Helvetica-Bold')
            .text(`TOTAL : ${formatAmount(totalMontant)}`, X0, y);

        // Pied de page
        doc.fontSize(8).fillColor('#999')
            .text(`ADAIM | Tous droits réservés`, 50, doc.page.height - 30, { align: 'center' });

        const writeStream = fs.createWriteStream(filePath);
        doc.pipe(writeStream);

        await new Promise((resolve, reject) => {
            writeStream.on('finish', resolve);
            writeStream.on('error', reject);
            doc.end();
        });

        res.download(filePath, filename, (err) => {
            if (err) console.error('Erreur de téléchargement:', err);
            fs.unlink(filePath, () => { });
        });

    } catch (error) {
        next(error);
    }
};

// ============ EXPORT DU RAPPORT FINANCIER ============
export const exportFinancialReportPDF = async (req, res, next) => {
    try {
        const { date_debut = '', date_fin = '' } = req.query;

        // Requête contributions par mois
        let contribWhere = '';
        let contribParams = [];
        if (date_debut) { contribWhere += ' WHERE date_contribution >= ?'; contribParams.push(date_debut); }
        if (date_fin) { contribWhere += (contribWhere ? ' AND' : ' WHERE') + ' date_contribution <= ?'; contribParams.push(date_fin); }

        const [contributions] = await pool.execute(`
            SELECT 
                DATE_FORMAT(date_contribution, '%Y-%m') as mois,
                COUNT(*) as nombre,
                COALESCE(SUM(montant), 0) as total
            FROM contributions
            ${contribWhere}
            GROUP BY mois
            ORDER BY mois ASC
        `, contribParams.length ? contribParams : undefined);

        // Requête dépenses par mois
        let expWhere = '';
        let expParams = [];
        if (date_debut) { expWhere += ' WHERE date_depense >= ?'; expParams.push(date_debut); }
        if (date_fin) { expWhere += (expWhere ? ' AND' : ' WHERE') + ' date_depense <= ?'; expParams.push(date_fin); }

        const [expenses] = await pool.execute(`
            SELECT 
                DATE_FORMAT(date_depense, '%Y-%m') as mois,
                COUNT(*) as nombre,
                COALESCE(SUM(montant), 0) as total
            FROM depenses
            ${expWhere}
            GROUP BY mois
            ORDER BY mois ASC
        `, expParams.length ? expParams : undefined);

        // Statistiques globales
        const [totalStats] = await pool.execute(`
            SELECT 
                (SELECT COALESCE(SUM(montant), 0) FROM contributions) as total_contributions,
                (SELECT COALESCE(SUM(montant), 0) FROM depenses) as total_expenses
        `);

        const totalContrib = parseFloat(totalStats[0].total_contributions) || 0;
        const totalExp = parseFloat(totalStats[0].total_expenses) || 0;
        const capital = totalContrib - totalExp;

        const doc = new PDFDocument({ size: 'A4', margin: 50 });
        const filename = `rapport_financier_${Date.now()}.pdf`;
        const filePath = path.join(exportDir, filename);

        // En-tête
        doc.fontSize(24).fillColor('#1a1a2e')
            .text('ADAIM', 50, 50, { align: 'center' })
            .fontSize(18)
            .text('Rapport Financier', 50, 80, { align: 'center' })
            .fontSize(10).fillColor('#666')
            .text(`Généré le ${formatDateTime(new Date())}`, 50, 105, { align: 'center' });

        // Résumé
        doc.fontSize(12).fillColor('#1a1a2e')
            .text('Résumé financier', 50, 140);

        const summaryY = 165;
        const summaryData = [
            ['Total des contributions', formatAmount(totalContrib)],
            ['Total des dépenses', formatAmount(totalExp)],
            ['Capital disponible', formatAmount(capital)],
            ['Nombre de contributions', contributions.reduce((sum, c) => sum + parseInt(c.nombre), 0)],
            ['Nombre de dépenses', expenses.reduce((sum, e) => sum + parseInt(e.nombre), 0)]
        ];

        doc.font('Helvetica').fontSize(9).fillColor('#444');
        summaryData.forEach((item, i) => {
            const yPos = summaryY + (i * 22);
            doc.text(item[0], 50, yPos, { width: 200 });
            doc.font('Helvetica-Bold').text(String(item[1]), 280, yPos);
            doc.font('Helvetica');
        });

        // Tableau mensuel
        const chartY = summaryY + (summaryData.length * 22) + 30;
        doc.fontSize(12).fillColor('#1a1a2e')
            .text('Évolution mensuelle', 50, chartY);

        const allMonths = new Map();
        contributions.forEach(c => {
            allMonths.set(c.mois, { contributions: parseFloat(c.total), expenses: 0 });
        });
        expenses.forEach(e => {
            if (allMonths.has(e.mois)) {
                allMonths.get(e.mois).expenses = parseFloat(e.total);
            } else {
                allMonths.set(e.mois, { contributions: 0, expenses: parseFloat(e.total) });
            }
        });

        const sortedMonths = Array.from(allMonths.keys()).sort();
        const X0 = 50;
        const colWidths = [70, 90, 90, 90];
        const headers = ['Mois', 'Contributions', 'Dépenses', 'Solde'];
        const FONT_SIZE = 8;

        let y = chartY + 25;
        y = drawTableRow(doc, headers, colWidths, X0, y, 'Helvetica-Bold', FONT_SIZE, true);

        sortedMonths.forEach(mois => {
            const data = allMonths.get(mois);
            const contrib = data?.contributions || 0;
            const exp = data?.expenses || 0;
            const solde = contrib - exp;

            const row = [
                mois,
                formatAmount(contrib),
                formatAmount(exp),
                formatAmount(solde)
            ];
            y = ensurePageSpace(doc, y, 30, headers, colWidths, X0, FONT_SIZE);
            y = drawTableRow(doc, row, colWidths, X0, y, 'Helvetica', FONT_SIZE);
        });

        // Pied de page
        doc.fontSize(8).fillColor('#999')
            .text(`ADAIM | Tous droits réservés`, 50, doc.page.height - 30, { align: 'center' });

        const writeStream = fs.createWriteStream(filePath);
        doc.pipe(writeStream);

        await new Promise((resolve, reject) => {
            writeStream.on('finish', resolve);
            writeStream.on('error', reject);
            doc.end();
        });

        res.download(filePath, filename, (err) => {
            if (err) console.error('Erreur de téléchargement:', err);
            fs.unlink(filePath, () => { });
        });

    } catch (error) {
        next(error);
    }
};