-- Feste Eingangsdiagnose pro Nutzer: bleibt bei Abbruch/Neuladen erhalten.
CREATE TABLE IF NOT EXISTS diagnosis_items (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  question_id TEXT NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  answered_at TEXT,
  PRIMARY KEY (user_id, question_id)
);

-- Im Admin bearbeitete Fragen werden vom Seed (läuft bei jedem Start) nicht überschrieben.
ALTER TABLE questions ADD COLUMN admin_edited INTEGER NOT NULL DEFAULT 0;

-- Gesundheitsnahe Angaben wurden nie ausgewertet und werden nicht mehr erhoben.
UPDATE learner_profiles SET adhs = 0, konzentration = 0, pruefungsangst = 0, rechenprobleme = 0, sprache = 0;
