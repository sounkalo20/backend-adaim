import { validators, validateUser } from '../utils/validators.js';
import { AppError } from '../utils/errors.js';

export const validateRegistration = (req, res, next) => {
    const errors = validateUser(req.body);

    if (Object.keys(errors).length > 0) {
        return res.status(400).json({
            status: 'fail',
            message: 'Données de validation invalides',
            errors
        });
    }

    next();
};

export const validateLogin = (req, res, next) => {
    const { identifier, mot_de_passe } = req.body;

    if (!identifier || !mot_de_passe) {
        return res.status(400).json({
            status: 'fail',
            message: 'Email/Téléphone et mot de passe sont requis'
        });
    }

    if (!validators.identifier(identifier)) {
        return res.status(400).json({
            status: 'fail',
            message: 'Identifiant invalide (email ou téléphone attendu)'
        });
    }

    next();
};

export const validatePasswordChange = (req, res, next) => {
    const { mot_de_passe_actuel, nouveau_mot_de_passe } = req.body;

    if (!mot_de_passe_actuel || !nouveau_mot_de_passe) {
        return res.status(400).json({
            status: 'fail',
            message: 'Mot de passe actuel et nouveau mot de passe sont requis'
        });
    }

    if (!validators.password(nouveau_mot_de_passe)) {
        return res.status(400).json({
            status: 'fail',
            message: 'Le nouveau mot de passe doit contenir au moins 8 caractères, une majuscule, une minuscule et un chiffre'
        });
    }

    next();
};

export const validateProfileUpdate = (req, res, next) => {
    const { nom, prenom, email, telephone, adresse, job } = req.body;

    const errors = {};

    if (nom && !validators.name(nom)) {
        errors.nom = 'Le nom doit contenir entre 2 et 100 caractères';
    }

    if (prenom && !validators.name(prenom)) {
        errors.prenom = 'Le prénom doit contenir entre 2 et 100 caractères';
    }

    if (email && !validators.email(email)) {
        errors.email = 'Veuillez entrer un email valide';
    }

    if (telephone && !validators.phone(telephone)) {
        errors.telephone = 'Veuillez entrer un numéro de téléphone valide';
    }

    if (Object.keys(errors).length > 0) {
        return res.status(400).json({
            status: 'fail',
            message: 'Données de validation invalides',
            errors
        });
    }

    next();
};