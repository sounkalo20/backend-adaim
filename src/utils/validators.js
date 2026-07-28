export const validators = {
    // Validation de l'email
    email: (email) => {
        const regex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        return regex.test(email);
    },
    
    // Validation du téléphone (format international)
    phone: (phone) => {
        const regex = /^\+?[0-9]{8,15}$/;
        return regex.test(phone);
    },
    
    // Validation du mot de passe (min 8 caractères, 1 majuscule, 1 minuscule, 1 chiffre)
    password: (password) => {
        const regex = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)[a-zA-Z\d@$!%*?&]{8,}$/;
        return regex.test(password);
    },
    
    // Validation du nom
    name: (name) => {
        return name && name.length >= 2 && name.length <= 100;
    },
    
    // Validation de l'identifiant (email ou téléphone)
    identifier: (identifier) => {
        return validators.email(identifier) || validators.phone(identifier);
    }
};

export const validateUser = (data) => {
    const errors = {};
    
    if (!data.nom || !validators.name(data.nom)) {
        errors.nom = 'Le nom doit contenir entre 2 et 100 caractères';
    }
    
    if (!data.prenom || !validators.name(data.prenom)) {
        errors.prenom = 'Le prénom doit contenir entre 2 et 100 caractères';
    }
    
    if (!data.email || !validators.email(data.email)) {
        errors.email = 'Veuillez entrer un email valide';
    }
    
    if (!data.telephone || !validators.phone(data.telephone)) {
        errors.telephone = 'Veuillez entrer un numéro de téléphone valide (8-15 chiffres)';
    }
    
    return errors;
};