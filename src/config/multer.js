import multer from 'multer';
import path from 'path';
import { fileURLToPath } from 'url';
import { dirname } from 'path';
import fs from 'fs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// ============ DOSSIER POUR LES JUSTIFICATIFS ============
const uploadDir = path.join(__dirname, '../../uploads/justificatifs');
if (!fs.existsSync(uploadDir)) {
    fs.mkdirSync(uploadDir, { recursive: true });
}

// ============ DOSSIER POUR LES PHOTOS DE PROFIL ============
const profileDir = path.join(__dirname, '../../uploads/profiles');
if (!fs.existsSync(profileDir)) {
    fs.mkdirSync(profileDir, { recursive: true });
}

// ============ CONFIGURATION POUR LES JUSTIFICATIFS ============
const storage = multer.diskStorage({
    destination: (req, file, cb) => {
        // Déterminer le dossier en fonction du champ
        if (file.fieldname === 'photo') {
            cb(null, profileDir);
        } else {
            cb(null, uploadDir);
        }
    },
    filename: (req, file, cb) => {
        const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
        const ext = path.extname(file.originalname);
        const name = path.basename(file.originalname, ext);
        cb(null, `${name}-${uniqueSuffix}${ext}`);
    }
});

// Filtre des fichiers
const fileFilter = (req, file, cb) => {
    const allowedTypes = [
        'image/jpeg', 'image/png', 'image/gif', 'image/webp',
        'application/pdf'
    ];
    
    // Pour les photos, on accepte uniquement les images
    if (file.fieldname === 'photo') {
        const imageTypes = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];
        if (imageTypes.includes(file.mimetype)) {
            cb(null, true);
        } else {
            cb(new Error('Format non supporté. Utilisez JPG, PNG, GIF ou WEBP.'), false);
        }
    } else {
        if (allowedTypes.includes(file.mimetype)) {
            cb(null, true);
        } else {
            cb(new Error('Format non supporté. Utilisez JPG, PNG, GIF, WEBP ou PDF.'), false);
        }
    }
};

// Limites
const limits = {
    fileSize: 5 * 1024 * 1024 // 5MB
};

export const upload = multer({
    storage,
    fileFilter,
    limits
});

// Middleware pour l'upload d'un seul fichier
export const uploadJustificatif = upload.single('justificatif');
export const uploadPhoto = upload.single('photo');