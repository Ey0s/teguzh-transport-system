ALTER TABLE support_requests
  ADD COLUMN IF NOT EXISTS company_id UUID REFERENCES bus_companies(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_support_requests_company
  ON support_requests(company_id);
