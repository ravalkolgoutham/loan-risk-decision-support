CREATE DATABASE IF NOT EXISTS loan_desk;
USE loan_desk;

CREATE TABLE IF NOT EXISTS borrowers (
    id INT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(120) NOT NULL,
    phone VARCHAR(40) NOT NULL DEFAULT '',
    occupation VARCHAR(80) NOT NULL,
    loan_amnt INT NOT NULL,
    fico INT NOT NULL,
    dti DOUBLE NOT NULL,
    emp_length INT NOT NULL,
    state VARCHAR(20) NOT NULL,
    eligible BOOLEAN NOT NULL,
    default_prob DOUBLE NOT NULL,
    risk_level VARCHAR(20) NOT NULL,
    status VARCHAR(20) NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS review_notes (
    id INT AUTO_INCREMENT PRIMARY KEY,
    borrower_id INT NOT NULL,
    note_text VARCHAR(500) NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (borrower_id) REFERENCES borrowers(id) ON DELETE CASCADE
);
