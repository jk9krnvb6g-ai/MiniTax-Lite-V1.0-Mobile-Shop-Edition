-- MiniTax Lite V2.0 — Mobile Shop Edition (SAM-DEV V1.3 Desktop Adaptation)
-- Production SQLite Schema (minitax.db) — Schema Version 4
-- All monetary values are stored as INTEGER Satang (1 THB = 100 Satang).

PRAGMA foreign_keys = ON;
PRAGMA journal_mode = WAL;
PRAGMA busy_timeout = 5000;

CREATE TABLE IF NOT EXISTS app_metadata (
  database_uuid TEXT PRIMARY KEY,
  schema_version INTEGER NOT NULL,
  application_version TEXT NOT NULL,
  creation_date TEXT NOT NULL,
  migration_metadata TEXT
);

CREATE TABLE IF NOT EXISTS schema_migrations (
  migration_id TEXT PRIMARY KEY,
  source_schema_version INTEGER NOT NULL,
  target_schema_version INTEGER NOT NULL,
  executed_at TEXT NOT NULL,
  migration_result TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  shop_json TEXT NOT NULL,
  vat_json TEXT NOT NULL,
  numbering_json TEXT NOT NULL,
  printing_json TEXT NOT NULL,
  preferences_json TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS customers (
  id TEXT PRIMARY KEY,
  customer_type TEXT NOT NULL CHECK (customer_type IN ('INDIVIDUAL', 'ORGANIZATION')),
  name TEXT NOT NULL,
  company_name TEXT,
  tax_id TEXT,
  address TEXT,
  branch_type TEXT NOT NULL DEFAULT 'HEAD_OFFICE',
  branch_code TEXT DEFAULT '00000',
  phone TEXT,
  email TEXT,
  notes TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sales_transactions (
  id TEXT PRIMARY KEY,
  sales_date TEXT NOT NULL,
  primary_document_id TEXT,
  sale_total_satang INTEGER NOT NULL DEFAULT 0,
  paid_total_satang INTEGER NOT NULL DEFAULT 0,
  sale_status TEXT NOT NULL DEFAULT 'ACTIVE',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS documents (
  id TEXT PRIMARY KEY,
  idempotency_key TEXT UNIQUE,
  document_type TEXT NOT NULL CHECK (document_type IN ('TAX', 'STAX', 'REC', 'TR', 'CN', 'DN')),
  document_number TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL CHECK (status IN ('DRAFT', 'ISSUED', 'CANCELLED', 'REPLACED')),
  transaction_id TEXT NOT NULL,
  counts_as_primary_sale INTEGER NOT NULL DEFAULT 1,
  recognizes_output_vat INTEGER NOT NULL DEFAULT 1,
  issue_date TEXT NOT NULL,
  sales_date TEXT NOT NULL,
  tax_date TEXT NOT NULL,
  tax_period TEXT NOT NULL,
  pricing_mode TEXT NOT NULL,
  vat_rate NUMERIC NOT NULL,
  seller_snapshot_json TEXT NOT NULL,
  buyer_snapshot_json TEXT NOT NULL,
  contract_number TEXT,
  subtotal_satang INTEGER NOT NULL,
  item_discount_total_satang INTEGER NOT NULL,
  document_discount_satang INTEGER NOT NULL,
  total_discount_satang INTEGER NOT NULL,
  standard_tax_base_satang INTEGER NOT NULL,
  zero_rated_base_satang INTEGER NOT NULL,
  exempt_base_satang INTEGER NOT NULL,
  taxable_amount_satang INTEGER NOT NULL,
  total_before_vat_satang INTEGER NOT NULL,
  vat_amount_satang INTEGER NOT NULL,
  grand_total_satang INTEGER NOT NULL,
  thai_amount_in_words TEXT NOT NULL,
  payment_method TEXT NOT NULL,
  paid_amount_satang INTEGER NOT NULL,
  outstanding_satang INTEGER NOT NULL,
  reference_document_id TEXT,
  reference_document_number TEXT,
  reference_document_date TEXT,
  adjustment_reason TEXT,
  original_amount_satang INTEGER,
  corrected_amount_satang INTEGER,
  difference_amount_satang INTEGER,
  cancelled_at TEXT,
  cancelled_by TEXT,
  cancellation_reason TEXT,
  replaced_by_document_id TEXT,
  replaced_by_document_number TEXT,
  is_deleted INTEGER NOT NULL DEFAULT 0,
  deleted_at TEXT,
  deleted_by TEXT,
  deleted_reason TEXT,
  notes TEXT,
  template_version TEXT NOT NULL,
  archived_pdf_path TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (transaction_id) REFERENCES sales_transactions(id)
);

CREATE TABLE IF NOT EXISTS document_items (
  id TEXT PRIMARY KEY,
  document_id TEXT NOT NULL,
  line_number INTEGER NOT NULL,
  product_code TEXT,
  category TEXT NOT NULL,
  description TEXT NOT NULL,
  unit TEXT,
  quantity NUMERIC NOT NULL,
  unit_price_satang INTEGER NOT NULL,
  discount_satang INTEGER NOT NULL,
  tax_treatment TEXT NOT NULL,
  vat_rate NUMERIC NOT NULL,
  tax_base_satang INTEGER NOT NULL,
  vat_amount_satang INTEGER NOT NULL,
  line_grand_total_satang INTEGER NOT NULL,
  FOREIGN KEY (document_id) REFERENCES documents(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS device_identifiers (
  id TEXT PRIMARY KEY,
  document_item_id TEXT NOT NULL,
  imei_1 TEXT,
  imei_2 TEXT,
  serial_number TEXT,
  brand TEXT,
  model TEXT,
  storage_capacity TEXT,
  ram TEXT,
  color TEXT,
  condition TEXT,
  warranty_period TEXT,
  warranty_expire_date TEXT,
  notes TEXT,
  FOREIGN KEY (document_item_id) REFERENCES document_items(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS payments (
  id TEXT PRIMARY KEY,
  transaction_id TEXT NOT NULL,
  document_id TEXT,
  payment_date TEXT NOT NULL,
  payment_amount_satang INTEGER NOT NULL,
  payment_method TEXT NOT NULL,
  payment_reference TEXT,
  FOREIGN KEY (transaction_id) REFERENCES sales_transactions(id)
);

CREATE TABLE IF NOT EXISTS purchase_vat (
  id TEXT PRIMARY KEY,
  invoice_date TEXT NOT NULL,
  receive_date TEXT NOT NULL,
  tax_period TEXT NOT NULL,
  invoice_number TEXT NOT NULL,
  supplier_name TEXT NOT NULL,
  supplier_tax_id TEXT NOT NULL,
  branch_type TEXT NOT NULL,
  branch_code TEXT NOT NULL,
  taxable_amount_satang INTEGER NOT NULL,
  vat_amount_satang INTEGER NOT NULL,
  total_amount_satang INTEGER NOT NULL,
  deductibility_status TEXT NOT NULL,
  deductible_vat_satang INTEGER NOT NULL,
  non_deductible_vat_satang INTEGER NOT NULL,
  adjustment_reference TEXT,
  notes TEXT,
  created_at TEXT NOT NULL,
  UNIQUE(supplier_tax_id, invoice_number)
);

CREATE TABLE IF NOT EXISTS sequences (
  id TEXT PRIMARY KEY,
  document_type TEXT NOT NULL,
  period_key TEXT NOT NULL,
  prefix TEXT NOT NULL,
  scope TEXT NOT NULL DEFAULT '',
  current_sequence INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL,
  UNIQUE(document_type, period_key, scope)
);

CREATE TABLE IF NOT EXISTS attachments (
  id TEXT PRIMARY KEY,
  related_entity_type TEXT NOT NULL,
  related_record_id TEXT NOT NULL,
  file_name TEXT NOT NULL,
  file_type TEXT NOT NULL,
  relative_path TEXT NOT NULL,
  file_checksum TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  timestamp TEXT NOT NULL,
  operator_info TEXT,
  details TEXT NOT NULL,
  document_id TEXT,
  document_number TEXT,
  reason TEXT,
  previous_values_json TEXT,
  new_values_json TEXT,
  related_document_id TEXT,
  application_version TEXT
);

-- Performance Indexes for 100,000+ documents (Section 32)
CREATE INDEX IF NOT EXISTS idx_documents_number ON documents(document_number);
CREATE INDEX IF NOT EXISTS idx_documents_issue_date ON documents(issue_date);
CREATE INDEX IF NOT EXISTS idx_documents_tax_date ON documents(tax_date);
CREATE INDEX IF NOT EXISTS idx_documents_tax_period ON documents(tax_period);
CREATE INDEX IF NOT EXISTS idx_documents_type ON documents(document_type);
CREATE INDEX IF NOT EXISTS idx_documents_status ON documents(status);
CREATE INDEX IF NOT EXISTS idx_documents_transaction_id ON documents(transaction_id);
CREATE INDEX IF NOT EXISTS idx_documents_contract_number ON documents(contract_number);
CREATE INDEX IF NOT EXISTS idx_documents_issue_created ON documents(issue_date DESC, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_document_items_doc_line ON document_items(document_id, line_number ASC);
CREATE INDEX IF NOT EXISTS idx_customers_tax_id ON customers(tax_id);
CREATE INDEX IF NOT EXISTS idx_device_imei1 ON device_identifiers(imei_1);
CREATE INDEX IF NOT EXISTS idx_device_imei2 ON device_identifiers(imei_2);
CREATE INDEX IF NOT EXISTS idx_device_serial ON device_identifiers(serial_number);
CREATE TABLE IF NOT EXISTS master_suggestions (
  id TEXT PRIMARY KEY,
  category TEXT NOT NULL CHECK (category IN ('PRODUCT_NAME', 'BRAND', 'MODEL', 'RAM', 'STORAGE', 'COLOR', 'WARRANTY')),
  value TEXT NOT NULL,
  normalized_value TEXT NOT NULL,
  parent_brand TEXT NOT NULL DEFAULT '',
  normalized_parent_brand TEXT NOT NULL DEFAULT '',
  default_category TEXT,
  default_unit_price_satang INTEGER,
  usage_count INTEGER NOT NULL DEFAULT 0,
  last_used_at TEXT,
  is_seed INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(category, normalized_parent_brand, normalized_value)
);

CREATE TABLE IF NOT EXISTS app_flags (
  flag_key TEXT PRIMARY KEY,
  flag_value TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_documents_is_deleted ON documents(is_deleted);
CREATE INDEX IF NOT EXISTS idx_documents_status_deleted ON documents(status, is_deleted);
CREATE INDEX IF NOT EXISTS idx_audit_logs_document_id ON audit_logs(document_id, timestamp DESC);
CREATE INDEX IF NOT EXISTS idx_purchase_vat_invoice ON purchase_vat(invoice_number);
CREATE INDEX IF NOT EXISTS idx_purchase_vat_period ON purchase_vat(tax_period);
CREATE INDEX IF NOT EXISTS idx_master_suggestions_cat_norm ON master_suggestions(category, normalized_parent_brand, normalized_value);
CREATE INDEX IF NOT EXISTS idx_master_suggestions_usage ON master_suggestions(category, usage_count DESC, last_used_at DESC);
CREATE INDEX IF NOT EXISTS idx_device_identifiers_item_id ON device_identifiers(document_item_id);
CREATE INDEX IF NOT EXISTS idx_documents_status_deleted_issue_created ON documents(status, is_deleted, issue_date DESC, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_documents_period_status ON documents(tax_period, status, is_deleted);

