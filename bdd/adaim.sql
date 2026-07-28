-- ============================================
-- BASE DE DONNÉES ADAIM
-- Association de Gestion Financière
-- ============================================

-- Création de la base de données
CREATE DATABASE IF NOT EXISTS adaim_db;
USE adaim_db;

-- ============================================
-- 1. TABLE DES UTILISATEURS
-- ============================================
CREATE TABLE users (
    id INT PRIMARY KEY AUTO_INCREMENT,
    photo VARCHAR(255) NULL,
    nom VARCHAR(100) NOT NULL,
    prenom VARCHAR(100) NOT NULL,
    email VARCHAR(255) UNIQUE NOT NULL,
    telephone VARCHAR(20) NOT NULL,
    adresse TEXT,  -- Nouveau champ ajouté
    job VARCHAR(100),  -- Nouveau champ ajouté
    mot_de_passe VARCHAR(255) NOT NULL,
    is_admin BOOLEAN DEFAULT FALSE,
    is_active BOOLEAN DEFAULT TRUE,
    date_inscription TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    last_login TIMESTAMP NULL,
    reset_password_token VARCHAR(255) NULL,
    reset_password_expires TIMESTAMP NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_email (email),
    INDEX idx_is_admin (is_admin),
    INDEX idx_is_active (is_active),
    INDEX idx_nom_prenom (nom, prenom)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================
-- 2. TABLE DES CATÉGORIES DE DÉPENSES
-- ============================================
CREATE TABLE categories_depenses (
    id INT PRIMARY KEY AUTO_INCREMENT,
    nom VARCHAR(100) NOT NULL,
    description TEXT NULL,
    is_active BOOLEAN DEFAULT TRUE,
    created_by INT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL,
    INDEX idx_nom (nom),
    INDEX idx_is_active (is_active)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================
-- 3. TABLE DES MOYENS DE PAIEMENT
-- ============================================
CREATE TABLE moyens_paiement (
    id INT PRIMARY KEY AUTO_INCREMENT,
    nom VARCHAR(100) NOT NULL,
    couleur VARCHAR(7) NOT NULL DEFAULT '#000000', -- Format hexadécimal
    icone VARCHAR(255) NULL,
    numero_associe VARCHAR(100) NULL,
    is_active BOOLEAN DEFAULT TRUE,
    created_by INT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL,
    INDEX idx_nom (nom),
    INDEX idx_is_active (is_active)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================
-- 4. TABLE DES CONTRIBUTIONS
-- ============================================
CREATE TABLE contributions (
    id INT PRIMARY KEY AUTO_INCREMENT,
    user_id INT NOT NULL,
    montant DECIMAL(15, 2) NOT NULL CHECK (montant > 0),
    date_contribution DATE NOT NULL,
    moyen_paiement_id INT NOT NULL,
    reference VARCHAR(100) NULL,
    observation TEXT NULL,
    created_by INT NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE RESTRICT,
    FOREIGN KEY (moyen_paiement_id) REFERENCES moyens_paiement(id) ON DELETE RESTRICT,
    FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE RESTRICT,
    INDEX idx_user_id (user_id),
    INDEX idx_date_contribution (date_contribution),
    INDEX idx_moyen_paiement (moyen_paiement_id),
    INDEX idx_created_by (created_by)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================
-- 5. TABLE DES DÉPENSES
-- ============================================
CREATE TABLE depenses (
    id INT PRIMARY KEY AUTO_INCREMENT,
    montant DECIMAL(15, 2) NOT NULL CHECK (montant > 0),
    categorie_id INT NOT NULL,
    moyen_paiement_id INT NOT NULL,
    date_depense DATE NOT NULL,
    description TEXT NOT NULL,
    justificatif VARCHAR(255) NULL, -- Chemin du fichier
    justificatif_type VARCHAR(50) NULL, -- Type MIME du fichier
    justificatif_nom VARCHAR(255) NULL, -- Nom original du fichier
    created_by INT NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (categorie_id) REFERENCES categories_depenses(id) ON DELETE RESTRICT,
    FOREIGN KEY (moyen_paiement_id) REFERENCES moyens_paiement(id) ON DELETE RESTRICT,
    FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE RESTRICT,
    INDEX idx_categorie_id (categorie_id),
    INDEX idx_date_depense (date_depense),
    INDEX idx_moyen_paiement (moyen_paiement_id),
    INDEX idx_created_by (created_by)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================
-- 6. TABLE DU JOURNAL D'ACTIVITÉ (AUDIT)
-- ============================================
CREATE TABLE journal_activite (
    id INT PRIMARY KEY AUTO_INCREMENT,
    user_id INT NOT NULL,
    action VARCHAR(255) NOT NULL,
    description TEXT NULL,
    ip_address VARCHAR(45) NULL,
    user_agent VARCHAR(255) NULL,
    date_action TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE RESTRICT,
    INDEX idx_user_id (user_id),
    INDEX idx_date_action (date_action),
    INDEX idx_action (action)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================
-- 7. TABLE DES NOTIFICATIONS
-- ============================================
CREATE TABLE notifications (
    id INT PRIMARY KEY AUTO_INCREMENT,
    user_id INT NOT NULL,
    type VARCHAR(50) NOT NULL, -- 'contribution', 'depense', 'promotion', etc.
    message TEXT NOT NULL,
    is_read BOOLEAN DEFAULT FALSE,
    lien VARCHAR(255) NULL,
    created_by INT NULL, -- L'utilisateur qui a créé la notification
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    read_at TIMESTAMP NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL,
    INDEX idx_user_id (user_id),
    INDEX idx_is_read (is_read),
    INDEX idx_type (type),
    INDEX idx_created_at (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================
-- 8. TABLE DES SESSIONS (Optionnelle)
-- ============================================
CREATE TABLE sessions (
    id VARCHAR(255) PRIMARY KEY,
    user_id INT NOT NULL,
    token VARCHAR(255) NOT NULL,
    ip_address VARCHAR(45) NOT NULL,
    user_agent VARCHAR(255) NULL,
    expires_at TIMESTAMP NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    INDEX idx_user_id (user_id),
    INDEX idx_token (token),
    INDEX idx_expires_at (expires_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================
-- 9. TABLE DES PARAMÈTRES DE L'APPLICATION
-- ============================================
CREATE TABLE parametres (
    id INT PRIMARY KEY AUTO_INCREMENT,
    cle VARCHAR(100) UNIQUE NOT NULL,
    valeur TEXT NOT NULL,
    description VARCHAR(255) NULL,
    updated_by INT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE SET NULL,
    INDEX idx_cle (cle)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================
-- 10. TABLE POUR LES EXPORTS (CACHING)
-- ============================================
CREATE TABLE exports (
    id INT PRIMARY KEY AUTO_INCREMENT,
    user_id INT NOT NULL,
    type VARCHAR(50) NOT NULL, -- 'membres', 'contributions', 'depenses', 'financier'
    format VARCHAR(10) NOT NULL, -- 'pdf', 'excel'
    fichier VARCHAR(255) NOT NULL, -- Chemin du fichier exporté
    taille INT NULL, -- Taille en octets
    date_export TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    status ENUM('en_attente', 'en_cours', 'termine', 'erreur') DEFAULT 'en_attente',
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    INDEX idx_user_id (user_id),
    INDEX idx_type (type),
    INDEX idx_date_export (date_export)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================
-- 11. TABLE POUR LES CONTRIBUTIONS EN ATTENTE
-- (Double validation - Évolution future)
-- ============================================
CREATE TABLE contributions_en_attente (
    id INT PRIMARY KEY AUTO_INCREMENT,
    contribution_id INT NOT NULL,
    validateur_id INT NULL,
    statut ENUM('en_attente', 'approuve', 'rejete') DEFAULT 'en_attente',
    commentaire TEXT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (contribution_id) REFERENCES contributions(id) ON DELETE CASCADE,
    FOREIGN KEY (validateur_id) REFERENCES users(id) ON DELETE SET NULL,
    INDEX idx_contribution_id (contribution_id),
    INDEX idx_statut (statut)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================
-- 12. TABLE POUR LES RECHERCHES GLOBALES
-- (Optimisation des performances)
-- ============================================
CREATE TABLE recherche_global (
    id INT PRIMARY KEY AUTO_INCREMENT,
    type ENUM('membre', 'contribution', 'depense') NOT NULL,
    reference_id INT NOT NULL,
    contenu TEXT NOT NULL,
    date_indexation TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_type (type),
    INDEX idx_contenu (contenu(255)),
    UNIQUE KEY unique_reference (type, reference_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================
-- DONNÉES INITIALES
-- ============================================

-- Insertion des catégories de dépenses par défaut
INSERT INTO categories_depenses (nom, description, is_active) VALUES
('Transport', 'Frais de transport, carburant, entretien véhicule', TRUE),
('Eau', 'Factures d\'eau', TRUE),
('Électricité', 'Factures d\'électricité', TRUE),
('Internet', 'Factures internet et télécommunications', TRUE),
('Loyer', 'Loyer des locaux', TRUE),
('Fournitures', 'Fournitures de bureau et matériel', TRUE),
('Maintenance', 'Maintenance et réparations', TRUE),
('Restauration', 'Repas et restauration', TRUE),
('Événementiel', 'Organisation d\'événements', TRUE),
('Divers', 'Dépenses diverses', TRUE);

-- Insertion des moyens de paiement par défaut
INSERT INTO moyens_paiement (nom, couleur, icone, numero_associe, is_active) VALUES
('Espèces', '#2ecc71', 'fas fa-money-bill-wave', NULL, TRUE),
('Orange Money', '#ff6600', 'fas fa-mobile-alt', NULL, TRUE),
('Wave', '#1a8cff', 'fas fa-wave-square', NULL, TRUE),
('Moov Money', '#00b3ff', 'fas fa-mobile-alt', NULL, TRUE),
('Banque', '#3498db', 'fas fa-university', NULL, TRUE),
('Chèque', '#9b59b6', 'fas fa-check', NULL, TRUE);

-- Insertion d'un administrateur par défaut (mot de passe: Admin@123)
INSERT INTO users (nom, prenom, email, telephone, adresse, job, mot_de_passe, is_admin, is_active) VALUES
('Admin', 'Système', 'admin@adaim.org', '+0000000000', 'Siège de l\'association', 'Administrateur', '$2b$10$YourHashedPasswordHere', TRUE, TRUE);

-- Insertion des paramètres par défaut
INSERT INTO parametres (cle, valeur, description) VALUES
('app_name', 'ADAIM - Gestion Financière', 'Nom de l\'application'),
('app_version', '1.0.0', 'Version de l\'application'),
('capital_initial', '0', 'Capital initial de l\'association'),
('date_creation', DATE_FORMAT(NOW(), '%Y-%m-%d'), 'Date de création de l\'association'),
('admin_email', 'admin@adaim.org', 'Email de l\'administrateur principal');

-- ============================================
-- VUES POUR LES STATISTIQUES
-- ============================================

-- Vue pour le tableau de bord (statistiques globales)
CREATE VIEW vue_statistiques_globales AS
SELECT 
    (SELECT COUNT(*) FROM users WHERE is_active = TRUE) AS total_membres,
    (SELECT COUNT(*) FROM users WHERE is_admin = TRUE AND is_active = TRUE) AS total_administrateurs,
    (SELECT COUNT(*) FROM contributions) AS total_contributions,
    (SELECT COUNT(*) FROM depenses) AS total_depenses,
    (SELECT COALESCE(SUM(montant), 0) FROM contributions) AS somme_contributions,
    (SELECT COALESCE(SUM(montant), 0) FROM depenses) AS somme_depenses,
    (SELECT COALESCE(SUM(montant), 0) FROM contributions) - (SELECT COALESCE(SUM(montant), 0) FROM depenses) AS capital_actuel;

-- Vue pour les contributions par mois
CREATE VIEW vue_contributions_mensuelles AS
SELECT 
    YEAR(date_contribution) AS annee,
    MONTH(date_contribution) AS mois,
    DATE_FORMAT(date_contribution, '%Y-%m') AS periode,
    COUNT(*) AS nombre_contributions,
    SUM(montant) AS total_montant,
    AVG(montant) AS montant_moyen
FROM contributions
WHERE date_contribution >= DATE_SUB(CURDATE(), INTERVAL 12 MONTH)
GROUP BY annee, mois, periode
ORDER BY annee DESC, mois DESC;

-- Vue pour les dépenses par mois
CREATE VIEW vue_depenses_mensuelles AS
SELECT 
    YEAR(date_depense) AS annee,
    MONTH(date_depense) AS mois,
    DATE_FORMAT(date_depense, '%Y-%m') AS periode,
    COUNT(*) AS nombre_depenses,
    SUM(montant) AS total_montant,
    AVG(montant) AS montant_moyen
FROM depenses
WHERE date_depense >= DATE_SUB(CURDATE(), INTERVAL 12 MONTH)
GROUP BY annee, mois, periode
ORDER BY annee DESC, mois DESC;

-- Vue pour la répartition des dépenses par catégorie
CREATE VIEW vue_depenses_par_categorie AS
SELECT 
    c.id AS categorie_id,
    c.nom AS categorie_nom,
    COUNT(d.id) AS nombre_depenses,
    COALESCE(SUM(d.montant), 0) AS total_montant,
    c.is_active
FROM categories_depenses c
LEFT JOIN depenses d ON c.id = d.categorie_id
WHERE c.is_active = TRUE OR c.id IN (SELECT DISTINCT categorie_id FROM depenses)
GROUP BY c.id, c.nom, c.is_active
ORDER BY total_montant DESC;

-- Vue pour les top contributeurs
CREATE VIEW vue_top_contributeurs AS
SELECT 
    u.id AS user_id,
    u.nom,
    u.prenom,
    u.email,
    COUNT(c.id) AS nombre_contributions,
    COALESCE(SUM(c.montant), 0) AS total_contribue,
    u.photo,
    u.date_inscription
FROM users u
LEFT JOIN contributions c ON u.id = c.user_id AND c.date_contribution >= DATE_SUB(CURDATE(), INTERVAL 1 YEAR)
WHERE u.is_active = TRUE
GROUP BY u.id, u.nom, u.prenom, u.email, u.photo, u.date_inscription
HAVING total_contribue > 0 OR nombre_contributions > 0
ORDER BY total_contribue DESC
LIMIT 10;

-- Vue pour l'historique des contributions par membre
CREATE VIEW vue_historique_membre AS
SELECT 
    u.id AS user_id,
    u.nom,
    u.prenom,
    c.id AS contribution_id,
    c.montant,
    c.date_contribution,
    mp.nom AS moyen_paiement,
    c.reference,
    c.observation,
    c.created_at AS date_enregistrement,
    createur.nom AS nom_createur,
    createur.prenom AS prenom_createur
FROM users u
JOIN contributions c ON u.id = c.user_id
JOIN moyens_paiement mp ON c.moyen_paiement_id = mp.id
JOIN users createur ON c.created_by = createur.id
ORDER BY c.date_contribution DESC, c.created_at DESC;

-- ============================================
-- PROCÉDURES STOCKÉES
-- ============================================

-- Procédure pour mettre à jour le capital (à exécuter après chaque contribution ou dépense)
DELIMITER //
CREATE PROCEDURE update_capital()
BEGIN
    DECLARE total_contrib DECIMAL(15,2);
    DECLARE total_dep DECIMAL(15,2);
    DECLARE capital_actuel DECIMAL(15,2);
    
    SELECT COALESCE(SUM(montant), 0) INTO total_contrib FROM contributions;
    SELECT COALESCE(SUM(montant), 0) INTO total_dep FROM depenses;
    
    SET capital_actuel = total_contrib - total_dep;
    
    UPDATE parametres 
    SET valeur = capital_actuel 
    WHERE cle = 'capital_actuel';
    
    -- Enregistrer dans le journal
    INSERT INTO journal_activite (user_id, action, description) 
    VALUES (1, 'MISE_A_JOUR_CAPITAL', CONCAT('Capital mis à jour : ', capital_actuel));
END //
DELIMITER ;

-- Procédure pour vérifier si c'est le dernier administrateur
DELIMITER //
CREATE FUNCTION est_dernier_admin(user_id INT) 
RETURNS BOOLEAN
DETERMINISTIC
BEGIN
    DECLARE admin_count INT;
    
    SELECT COUNT(*) INTO admin_count 
    FROM users 
    WHERE is_admin = TRUE AND is_active = TRUE AND id != user_id;
    
    RETURN admin_count = 0;
END //
DELIMITER ;

-- Trigger pour empêcher la suppression du dernier admin
DELIMITER //
CREATE TRIGGER before_user_update 
BEFORE UPDATE ON users
FOR EACH ROW
BEGIN
    IF OLD.is_admin = TRUE AND NEW.is_admin = FALSE AND OLD.is_active = TRUE THEN
        IF (SELECT est_dernier_admin(OLD.id)) THEN
            SIGNAL SQLSTATE '45000' 
            SET MESSAGE_TEXT = 'Impossible de rétrograder le dernier administrateur';
        END IF;
    END IF;
END //
DELIMITER ;

-- Trigger pour journaliser les actions sur les contributions
DELIMITER //
CREATE TRIGGER after_contribution_insert 
AFTER INSERT ON contributions
FOR EACH ROW
BEGIN
    INSERT INTO journal_activite (user_id, action, description) 
    VALUES (NEW.created_by, 'AJOUT_CONTRIBUTION', 
            CONCAT('Contribution de ', NEW.montant, ' par l\'utilisateur ', NEW.user_id));
            
    INSERT INTO notifications (user_id, type, message, created_by)
    VALUES (NEW.user_id, 'contribution', 
            CONCAT('Une nouvelle contribution de ', NEW.montant, ' a été enregistrée.'), 
            NEW.created_by);
END //
DELIMITER ;

-- Trigger pour journaliser les actions sur les dépenses
DELIMITER //
CREATE TRIGGER after_depense_insert 
AFTER INSERT ON depenses
FOR EACH ROW
BEGIN
    INSERT INTO journal_activite (user_id, action, description) 
    VALUES (NEW.created_by, 'AJOUT_DEPENSE', 
            CONCAT('Dépense de ', NEW.montant, ' dans la catégorie ', NEW.categorie_id));
            
    -- Notification aux administrateurs (à implémenter côté application)
END //
DELIMITER ;

-- Trigger pour mettre à jour la recherche globale
DELIMITER //
CREATE TRIGGER after_user_insert 
AFTER INSERT ON users
FOR EACH ROW
BEGIN
    INSERT INTO recherche_global (type, reference_id, contenu) 
    VALUES ('membre', NEW.id, 
            CONCAT(NEW.nom, ' ', NEW.prenom, ' ', NEW.email, ' ', NEW.telephone, ' ', COALESCE(NEW.adresse, '')));
END //
DELIMITER ;

-- ============================================
-- INDEX ADDITIONNELS POUR LES PERFORMANCES
-- ============================================

-- Index pour les recherches textuelles
CREATE FULLTEXT INDEX ft_users_nom_prenom ON users(nom, prenom);
CREATE FULLTEXT INDEX ft_users_email ON users(email);
CREATE FULLTEXT INDEX ft_depenses_description ON depenses(description);
CREATE FULLTEXT INDEX ft_contributions_observation ON contributions(observation);

-- Index composites pour les requêtes courantes
CREATE INDEX idx_users_admin_active ON users(is_admin, is_active);
CREATE INDEX idx_contributions_user_date ON contributions(user_id, date_contribution);
CREATE INDEX idx_depenses_categorie_date ON depenses(categorie_id, date_depense);
CREATE INDEX idx_notifications_user_read ON notifications(user_id, is_read);

-- ============================================
-- FIN DU SCRIPT
-- ============================================