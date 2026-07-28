import bcrypt from 'bcryptjs';
import mysql from 'mysql2/promise';
import dotenv from 'dotenv';

dotenv.config();

const ADMIN = {
    nom: 'Admin',
    prenom: 'ADAIM',
    email: 'admin@adaim.com',
    telephone: '0600000000',
    mot_de_passe: 'Admin@2024!',
    adresse: 'Siège ADAIM',
    job: 'Administrateur',
};

async function createAdmin() {
    const pool = mysql.createPool({
        host: process.env.DB_HOST || 'localhost',
        user: process.env.DB_USER || 'root',
        password: process.env.DB_PASSWORD || '',
        database: process.env.DB_NAME || 'adaim_db',
    });

    try {
        // Hacher le mot de passe
        const salt = await bcrypt.genSalt(10);
        const hashedPassword = await bcrypt.hash(ADMIN.mot_de_passe, salt);

        // Vérifier si l'admin existe déjà
        const [existing] = await pool.execute(
            'SELECT id FROM users WHERE email = ?',
            [ADMIN.email]
        );

        if (existing.length > 0) {
            console.log('⚠️  Un utilisateur avec cet email existe déjà. Mise à jour en admin...');
            await pool.execute(
                'UPDATE users SET is_admin = TRUE WHERE email = ?',
                [ADMIN.email]
            );
            console.log('✅ Utilisateur mis à jour en admin avec succès !');
        } else {
            await pool.execute(
                `INSERT INTO users (nom, prenom, email, telephone, adresse, job, mot_de_passe, is_admin, is_active)
                 VALUES (?, ?, ?, ?, ?, ?, ?, TRUE, TRUE)`,
                [ADMIN.nom, ADMIN.prenom, ADMIN.email, ADMIN.telephone, ADMIN.adresse, ADMIN.job, hashedPassword]
            );
            console.log('✅ Admin créé avec succès !');
        }

        console.log('\n========================================');
        console.log('        IDENTIFIANTS DE CONNEXION');
        console.log('========================================');
        console.log(`  Email    : ${ADMIN.email}`);
        console.log(`  Mot de passe : ${ADMIN.mot_de_passe}`);
        console.log('========================================\n');

    } catch (error) {
        console.error('❌ Erreur:', error.message);
    } finally {
        await pool.end();
    }
}

createAdmin();
