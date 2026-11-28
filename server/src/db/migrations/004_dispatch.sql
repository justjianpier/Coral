CREATE TABLE shipments (
  order_id INTEGER PRIMARY KEY REFERENCES orders(id) ON DELETE RESTRICT,
  carrier VARCHAR(120),
  tracking_number VARCHAR(120),
  prepared_at TIMESTAMPTZ,
  shipped_at TIMESTAMPTZ,
  delivered_at TIMESTAMPTZ
);
