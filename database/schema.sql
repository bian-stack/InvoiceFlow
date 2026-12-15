CREATE DATABASE IF NOT EXISTS invoiceflow
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE invoiceflow;

CREATE TABLE IF NOT EXISTS invoices (
  id VARCHAR(64) NOT NULL,
  invoice_number VARCHAR(100) NOT NULL,
  customer_id VARCHAR(64) NULL,
  customer_name VARCHAR(255) NOT NULL,
  customer_phone VARCHAR(80) NOT NULL DEFAULT '',
  customer_address TEXT NOT NULL,
  issue_date DATE NOT NULL,
  due_date DATE NOT NULL,
  status ENUM('paid', 'unpaid') NOT NULL DEFAULT 'unpaid',
  discount DECIMAL(14, 2) NOT NULL DEFAULT 0,
  additional_fee DECIMAL(14, 2) NOT NULL DEFAULT 0,
  tax DECIMAL(5, 2) NOT NULL DEFAULT 0,
  notes TEXT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY invoices_invoice_number_unique (invoice_number),
  KEY invoices_issue_date_idx (issue_date)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS invoice_items (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  invoice_id VARCHAR(64) NOT NULL,
  product_id VARCHAR(64) NULL,
  name VARCHAR(255) NOT NULL,
  description TEXT NOT NULL,
  quantity DECIMAL(12, 3) NOT NULL,
  unit VARCHAR(80) NOT NULL,
  unit_price DECIMAL(14, 2) NOT NULL,
  position INT UNSIGNED NOT NULL,
  PRIMARY KEY (id),
  KEY invoice_items_invoice_id_idx (invoice_id),
  CONSTRAINT invoice_items_invoice_fk
    FOREIGN KEY (invoice_id) REFERENCES invoices (id)
    ON DELETE CASCADE
) ENGINE=InnoDB;
