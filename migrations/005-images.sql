-- ============================================
-- Migration 005: photos for parishes, events (activities) and announcements
-- Stores a path such as /uploads/2026/11/abc.jpg (relative to the API origin)
-- ============================================
ALTER TABLE unite_ecclesiale ADD COLUMN IF NOT EXISTS image_url VARCHAR(500);
ALTER TABLE activite ADD COLUMN IF NOT EXISTS image_url VARCHAR(500);
ALTER TABLE communiques_paroissiaux ADD COLUMN IF NOT EXISTS image_url VARCHAR(500);
