import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import dotenv from 'dotenv';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path'; // ← AJOUT: importer dirname et join
import { testConnection } from './config/db.js';
import authRoutes from './routes/authRoutes.js';
import dashboardRoutes from './routes/dashboardRoutes.js';
import memberRoutes from './routes/memberRoutes.js';
import contributionRoutes from './routes/contributionRoutes.js';
import paymentMethodRoutes from './routes/paymentMethodRoutes.js';
import categoryRoutes from './routes/categoryRoutes.js';
import expenseRoutes from './routes/expenseRoutes.js';
import activityLogRoutes from './routes/activityLogRoutes.js';
import profileRoutes from './routes/profileRoutes.js';
import publicRoutes from './routes/publicRoutes.js';
import exportRoutes from './routes/exportRoutes.js';
import excelRoutes from './routes/excelRoutes.js';
import { errorHandler } from './utils/errors.js';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 5000;

// ============ DÉFINIR __dirname ============
const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename); // ← MAINTENANT dirname est défini

// Middlewares de sécurité et parsing
app.use(helmet({
    crossOriginResourcePolicy: { policy: "cross-origin" }
}));
app.use(cors({
    origin: process.env.FRONTEND_URL || 'http://localhost:5173',
    credentials: true
}));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// ============ FICHIERS STATIQUES ============
app.use('/uploads', express.static(join(__dirname, '../uploads')));

// ============ ROUTES ============
app.use('/api/auth', authRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/members', memberRoutes);
app.use('/api/contributions', contributionRoutes);
app.use('/api/payment-methods', paymentMethodRoutes);
app.use('/api/categories', categoryRoutes);
app.use('/api/expenses', expenseRoutes);
app.use('/api/activity-logs', activityLogRoutes);
app.use('/api/profile', profileRoutes);
app.use('/api/public', publicRoutes);
app.use('/api/exports', exportRoutes);
app.use('/api/exports/excel', excelRoutes);

// Route de test
app.get('/api/health', (req, res) => {
    res.status(200).json({
        status: 'OK',
        message: 'API ADAIM opérationnelle',
        timestamp: new Date().toISOString()
    });
});

// Middleware de gestion d'erreurs
app.use(errorHandler);

// ============ DÉMARRAGE DU SERVEUR ============
const startServer = async () => {
    const dbConnected = await testConnection();
    if (!dbConnected) {
        console.error('❌ Impossible de démarrer le serveur sans base de données');
        process.exit(1);
    }

    app.listen(PORT, () => {
        console.log(`🚀 Serveur démarré sur le port ${PORT}`);
        console.log(`📚 API: http://localhost:${PORT}/api/health`);
        console.log(`📁 Uploads: http://localhost:${PORT}/uploads`);
    });
};

startServer();