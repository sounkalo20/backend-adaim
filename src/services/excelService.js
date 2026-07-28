import ExcelJS from 'exceljs';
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
const formatCurrency = (amount) => {
    return new Intl.NumberFormat('fr-FR', {
        style: 'currency',
        currency: 'XOF',
        minimumFractionDigits: 0,
        maximumFractionDigits: 0
    }).format(amount || 0);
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

// ============ STYLES EXCEL ============
const headerStyle = {
    font: { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 },
    fill: { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1a1a2e' } },
    alignment: { horizontal: 'center', vertical: 'middle' },
    border: {
        top: { style: 'thin' },
        left: { style: 'thin' },
        bottom: { style: 'thin' },
        right: { style: 'thin' }
    }
};

const cellStyle = {
    alignment: { vertical: 'middle' },
    border: {
        top: { style: 'thin' },
        left: { style: 'thin' },
        bottom: { style: 'thin' },
        right: { style: 'thin' }
    }
};

const titleStyle = {
    font: { bold: true, size: 16, color: { argb: 'FF1a1a2e' } },
    alignment: { horizontal: 'center', vertical: 'middle' }
};

const subtitleStyle = {
    font: { size: 10, color: { argb: 'FF666666' } },
    alignment: { horizontal: 'center', vertical: 'middle' }
};

// ============ EXPORT DES MEMBRES ============
export const exportMembersExcel = async (req, res, next) => {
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
                is_admin, is_active, date_inscription, last_login
            FROM users
            ${whereClause}
            ORDER BY nom, prenom
        `);

        if (members.length === 0) {
            throw new AppError('Aucun membre à exporter', 404);
        }

        // Création du workbook Excel
        const workbook = new ExcelJS.Workbook();
        workbook.creator = 'ADAIM';
        workbook.created = new Date();

        const worksheet = workbook.addWorksheet('Membres', {
            properties: { tabColor: { argb: 'FF1a1a2e' } }
        });

        // Titre
        worksheet.mergeCells('A1:H1');
        const titleCell = worksheet.getCell('A1');
        titleCell.value = 'ADAIM - Liste des Membres';
        titleCell.style = titleStyle;

        // Sous-titre
        worksheet.mergeCells('A2:H2');
        const subtitleCell = worksheet.getCell('A2');
        subtitleCell.value = `Généré le ${formatDateTime(new Date())}`;
        subtitleCell.style = subtitleStyle;

        // Statistiques
        const total = members.length;
        const admins = members.filter(m => m.is_admin).length;
        const actifs = members.filter(m => m.is_active).length;

        worksheet.mergeCells('A4:C4');
        worksheet.getCell('A4').value = `Total: ${total} membres`;
        worksheet.getCell('A4').font = { bold: true };

        worksheet.mergeCells('D4:F4');
        worksheet.getCell('D4').value = `Administrateurs: ${admins}`;
        worksheet.getCell('D4').font = { bold: true };

        worksheet.mergeCells('G4:H4');
        worksheet.getCell('G4').value = `Membres actifs: ${actifs}`;
        worksheet.getCell('G4').font = { bold: true };

        // En-têtes
        const headers = [
            { header: 'ID', key: 'id', width: 10 },
            { header: 'Nom', key: 'nom', width: 20 },
            { header: 'Prénom', key: 'prenom', width: 20 },
            { header: 'Email', key: 'email', width: 30 },
            { header: 'Téléphone', key: 'telephone', width: 20 },
            { header: 'Adresse', key: 'adresse', width: 30 },
            { header: 'Rôle', key: 'role', width: 15 },
            { header: 'Statut', key: 'statut', width: 15 },
            { header: 'Date d\'inscription', key: 'date_inscription', width: 20 },
            { header: 'Dernière connexion', key: 'last_login', width: 20 }
        ];

        worksheet.addRow(headers.map(h => h.header));
        const headerRow = worksheet.getRow(6);
        headerRow.eachCell((cell) => {
            cell.style = headerStyle;
        });
        headerRow.height = 30;

        // Données
        members.forEach((member) => {
            const row = worksheet.addRow([
                member.id,
                member.nom || '-',
                member.prenom || '-',
                member.email || '-',
                member.telephone || '-',
                member.adresse || '-',
                member.is_admin ? 'Administrateur' : 'Membre',
                member.is_active ? 'Actif' : 'Inactif',
                formatDate(member.date_inscription),
                member.last_login ? formatDateTime(member.last_login) : '-'
            ]);

            row.eachCell((cell) => {
                cell.style = cellStyle;
                cell.alignment = { ...cell.alignment, wrapText: true };
            });
            row.height = 25;

            // Coloriage des rôles
            if (member.is_admin) {
                row.getCell(7).font = { color: { argb: 'FF7c3aed' }, bold: true };
            }

            // Coloriage des statuts
            if (member.is_active) {
                row.getCell(8).font = { color: { argb: 'FF22c55e' }, bold: true };
            } else {
                row.getCell(8).font = { color: { argb: 'FFef4444' }, bold: true };
            }
        });

        // Ajuster les largeurs
        headers.forEach((h, index) => {
            worksheet.getColumn(index + 1).width = h.width;
        });

        // Filtrer
        worksheet.autoFilter = {
            from: 'A6',
            to: `J${6 + members.length}`
        };

        // Générer le fichier
        const filename = `membres_${Date.now()}.xlsx`;
        const filePath = path.join(exportDir, filename);

        await workbook.xlsx.writeFile(filePath);

        res.download(filePath, filename, (err) => {
            if (err) console.error('Erreur de téléchargement:', err);
            fs.unlink(filePath, () => { });
        });

    } catch (error) {
        next(error);
    }
};

// ============ EXPORT DES CONTRIBUTIONS ============
export const exportContributionsExcel = async (req, res, next) => {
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

        const [contributions] = await pool.execute(`
            SELECT 
                c.id, c.montant, c.date_contribution, c.reference, c.observation,
                u.nom as membre_nom, u.prenom as membre_prenom, u.email as membre_email,
                mp.nom as moyen_paiement,
                createur.nom as createur_nom, createur.prenom as createur_prenom,
                c.created_at
            FROM contributions c
            INNER JOIN users u ON c.user_id = u.id
            INNER JOIN moyens_paiement mp ON c.moyen_paiement_id = mp.id
            LEFT JOIN users createur ON c.created_by = createur.id
            ${whereClause}
            ORDER BY c.date_contribution DESC
        `);

        if (contributions.length === 0) {
            throw new AppError('Aucune contribution à exporter', 404);
        }

        const totalMontant = contributions.reduce((sum, c) => sum + parseFloat(c.montant), 0);

        const workbook = new ExcelJS.Workbook();
        workbook.creator = 'ADAIM';
        workbook.created = new Date();

        const worksheet = workbook.addWorksheet('Contributions', {
            properties: { tabColor: { argb: 'FF16a34a' } }
        });

        // Titre
        worksheet.mergeCells('A1:I1');
        const titleCell = worksheet.getCell('A1');
        titleCell.value = 'ADAIM - Liste des Contributions';
        titleCell.style = titleStyle;

        worksheet.mergeCells('A2:I2');
        const subtitleCell = worksheet.getCell('A2');
        subtitleCell.value = `Généré le ${formatDateTime(new Date())}`;
        subtitleCell.style = subtitleStyle;

        // Statistiques
        worksheet.mergeCells('A4:D4');
        worksheet.getCell('A4').value = `Total: ${contributions.length} contributions`;
        worksheet.getCell('A4').font = { bold: true };

        worksheet.mergeCells('E4:I4');
        worksheet.getCell('E4').value = `Montant total: ${formatCurrency(totalMontant)}`;
        worksheet.getCell('E4').font = { bold: true, color: { argb: 'FF16a34a' } };

        // En-têtes
        const headers = [
            { header: 'ID', key: 'id', width: 10 },
            { header: 'Membre', key: 'membre', width: 25 },
            { header: 'Email', key: 'email', width: 30 },
            { header: 'Montant', key: 'montant', width: 15 },
            { header: 'Date', key: 'date', width: 15 },
            { header: 'Moyen de paiement', key: 'moyen', width: 20 },
            { header: 'Référence', key: 'reference', width: 20 },
            { header: 'Observation', key: 'observation', width: 30 },
            { header: 'Enregistré par', key: 'createur', width: 25 }
        ];

        worksheet.addRow(headers.map(h => h.header));
        const headerRow = worksheet.getRow(6);
        headerRow.eachCell((cell) => {
            cell.style = headerStyle;
        });
        headerRow.height = 30;

        // Données
        contributions.forEach((contribution) => {
            const row = worksheet.addRow([
                contribution.id,
                `${contribution.membre_prenom} ${contribution.membre_nom}`,
                contribution.membre_email || '-',
                contribution.montant,
                formatDate(contribution.date_contribution),
                contribution.moyen_paiement || '-',
                contribution.reference || '-',
                contribution.observation || '-',
                contribution.createur_prenom ? `${contribution.createur_prenom} ${contribution.createur_nom}` : '-'
            ]);

            row.eachCell((cell) => {
                cell.style = cellStyle;
                cell.alignment = { ...cell.alignment, wrapText: true };
            });
            row.height = 25;

            // Format monétaire
            row.getCell(4).numFmt = '#,##0';
            row.getCell(4).font = { color: { argb: 'FF16a34a' }, bold: true };
        });

        // Ajuster les largeurs
        headers.forEach((h, index) => {
            worksheet.getColumn(index + 1).width = h.width;
        });

        // Filtrer
        worksheet.autoFilter = {
            from: 'A6',
            to: `I${6 + contributions.length}`
        };

        const filename = `contributions_${Date.now()}.xlsx`;
        const filePath = path.join(exportDir, filename);

        await workbook.xlsx.writeFile(filePath);

        res.download(filePath, filename, (err) => {
            if (err) console.error('Erreur de téléchargement:', err);
            fs.unlink(filePath, () => { });
        });

    } catch (error) {
        next(error);
    }
};

// ============ EXPORT DES DÉPENSES ============
export const exportExpensesExcel = async (req, res, next) => {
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

        const [expenses] = await pool.execute(`
            SELECT 
                d.id, d.montant, d.date_depense, d.description,
                c.nom as categorie_nom,
                mp.nom as moyen_paiement,
                u.nom as createur_nom, u.prenom as createur_prenom,
                d.created_at
            FROM depenses d
            INNER JOIN categories_depenses c ON d.categorie_id = c.id
            INNER JOIN moyens_paiement mp ON d.moyen_paiement_id = mp.id
            LEFT JOIN users u ON d.created_by = u.id
            ${whereClause}
            ORDER BY d.date_depense DESC
        `);

        if (expenses.length === 0) {
            throw new AppError('Aucune dépense à exporter', 404);
        }

        const totalMontant = expenses.reduce((sum, e) => sum + parseFloat(e.montant), 0);

        const workbook = new ExcelJS.Workbook();
        workbook.creator = 'ADAIM';
        workbook.created = new Date();

        const worksheet = workbook.addWorksheet('Dépenses', {
            properties: { tabColor: { argb: 'FFdc2626' } }
        });

        // Titre
        worksheet.mergeCells('A1:H1');
        const titleCell = worksheet.getCell('A1');
        titleCell.value = 'ADAIM - Liste des Dépenses';
        titleCell.style = titleStyle;

        worksheet.mergeCells('A2:H2');
        const subtitleCell = worksheet.getCell('A2');
        subtitleCell.value = `Généré le ${formatDateTime(new Date())}`;
        subtitleCell.style = subtitleStyle;

        // Statistiques
        worksheet.mergeCells('A4:D4');
        worksheet.getCell('A4').value = `Total: ${expenses.length} dépenses`;
        worksheet.getCell('A4').font = { bold: true };

        worksheet.mergeCells('E4:H4');
        worksheet.getCell('E4').value = `Montant total: ${formatCurrency(totalMontant)}`;
        worksheet.getCell('E4').font = { bold: true, color: { argb: 'FFdc2626' } };

        // En-têtes
        const headers = [
            { header: 'ID', key: 'id', width: 10 },
            { header: 'Description', key: 'description', width: 30 },
            { header: 'Montant', key: 'montant', width: 15 },
            { header: 'Catégorie', key: 'categorie', width: 20 },
            { header: 'Moyen de paiement', key: 'moyen', width: 20 },
            { header: 'Date', key: 'date', width: 15 },
            { header: 'Justificatif', key: 'justificatif', width: 15 },
            { header: 'Enregistré par', key: 'createur', width: 25 }
        ];

        worksheet.addRow(headers.map(h => h.header));
        const headerRow = worksheet.getRow(6);
        headerRow.eachCell((cell) => {
            cell.style = headerStyle;
        });
        headerRow.height = 30;

        // Données
        expenses.forEach((expense) => {
            const row = worksheet.addRow([
                expense.id,
                expense.description || '-',
                expense.montant,
                expense.categorie_nom || '-',
                expense.moyen_paiement || '-',
                formatDate(expense.date_depense),
                expense.justificatif ? 'Oui' : 'Non',
                expense.createur_prenom ? `${expense.createur_prenom} ${expense.createur_nom}` : '-'
            ]);

            row.eachCell((cell) => {
                cell.style = cellStyle;
                cell.alignment = { ...cell.alignment, wrapText: true };
            });
            row.height = 25;

            // Format monétaire
            row.getCell(3).numFmt = '#,##0';
            row.getCell(3).font = { color: { argb: 'FFdc2626' }, bold: true };
        });

        // Ajuster les largeurs
        headers.forEach((h, index) => {
            worksheet.getColumn(index + 1).width = h.width;
        });

        // Filtrer
        worksheet.autoFilter = {
            from: 'A6',
            to: `H${6 + expenses.length}`
        };

        const filename = `depenses_${Date.now()}.xlsx`;
        const filePath = path.join(exportDir, filename);

        await workbook.xlsx.writeFile(filePath);

        res.download(filePath, filename, (err) => {
            if (err) console.error('Erreur de téléchargement:', err);
            fs.unlink(filePath, () => { });
        });

    } catch (error) {
        next(error);
    }
};