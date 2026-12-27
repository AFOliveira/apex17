-- npx wrangler d1 execute apex17 --remote --config cloudflare/wrangler.jsonc --file cloudflare/conta.sql
CREATE TABLE IF NOT EXISTS visitas (id TEXT PRIMARY KEY, abriu INTEGER NOT NULL, visto INTEGER NOT NULL, pessoa TEXT NOT NULL, pais TEXT, aparelho TEXT, lingua TEXT, origem TEXT, convite INTEGER, pronto INTEGER,
  partidas INTEGER, acabadas INTEGER, segundos INTEGER, amigos INTEGER, dois INTEGER, juntos INTEGER, circuito TEXT);
CREATE INDEX IF NOT EXISTS por_pessoa ON visitas (pessoa);
CREATE INDEX IF NOT EXISTS por_hora ON visitas (abriu);
CREATE TABLE IF NOT EXISTS sal (dia TEXT PRIMARY KEY, valor TEXT NOT NULL);
-- quadro mundial (tempos.js). ficha: número sorteado no aparelho de quem joga, para a mesma pessoa melhorar o seu tempo em vez de aparecer duas vezes
CREATE TABLE IF NOT EXISTS tempos (n INTEGER PRIMARY KEY, circuito TEXT NOT NULL, modo TEXT NOT NULL, tempo INTEGER NOT NULL, iniciais TEXT NOT NULL, pais TEXT, equipa INTEGER, aparelho TEXT, ficha TEXT NOT NULL, pessoa TEXT, quando INTEGER,
  UNIQUE (circuito, modo, ficha, iniciais));
CREATE INDEX IF NOT EXISTS por_tempo ON tempos (circuito, modo, tempo);
CREATE INDEX IF NOT EXISTS tempos_por_pessoa ON tempos (pessoa);
