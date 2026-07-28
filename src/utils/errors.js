export class AppError extends Error {
    constructor(message, statusCode = 400) {
        super(message);
        this.statusCode = statusCode;
        this.status = `${statusCode}`.startsWith('4') ? 'fail' : 'error';
        Error.captureStackTrace(this, this.constructor);
    }
}

export const errorHandler = (err, req, res, next) => {
    console.error('❌ Error:', err);

    // Erreurs de validation Joi/express-validator
    if (err.name === 'ValidationError') {
        return res.status(400).json({
            status: 'fail',
            message: err.message,
            errors: err.errors
        });
    }

    // Erreurs de duplication MySQL
    if (err.code === 'ER_DUP_ENTRY') {
        return res.status(400).json({
            status: 'fail',
            message: 'Cet email ou numéro de téléphone est déjà utilisé'
        });
    }

    // Erreurs de clé étrangère
    if (err.code === 'ER_NO_REFERENCED_ROW') {
        return res.status(400).json({
            status: 'fail',
            message: 'Référence invalide'
        });
    }

    const statusCode = err.statusCode || 500;
    const message = err.message || 'Erreur interne du serveur';

    res.status(statusCode).json({
        status: err.status || 'error',
        message
    });
};