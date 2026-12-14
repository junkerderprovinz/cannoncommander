package shares

import (
	"context"
	"crypto/rand"
	"database/sql"

	"github.com/junkerderprovinz/cannoncommander/backend/internal/database/migrate"
)

func init() {
	migrate.Register(migrate.Main,
		migrate.SQL("shares/001_links",
			// The table called shares belongs to the links of the FileBrowser
			// code, so these get tables of their own.
			`CREATE TABLE share_links (
				id TEXT PRIMARY KEY,
				slug TEXT NOT NULL UNIQUE,
				owner_id INTEGER NOT NULL,
				owner TEXT NOT NULL,
				kind TEXT NOT NULL,
				name TEXT NOT NULL,
				password_hash TEXT NOT NULL,
				expires_at INTEGER,
				download_limit INTEGER NOT NULL,
				downloads INTEGER NOT NULL,
				views INTEGER NOT NULL,
				uploads INTEGER NOT NULL,
				upload_limit INTEGER NOT NULL,
				uploaded INTEGER NOT NULL,
				notify INTEGER NOT NULL,
				created_at INTEGER NOT NULL,
				updated_at INTEGER NOT NULL
			)`,
			`CREATE INDEX share_links_owner ON share_links (owner_id)`,
			`CREATE TABLE share_link_paths (
				share_id TEXT NOT NULL,
				seq INTEGER NOT NULL,
				path TEXT NOT NULL,
				PRIMARY KEY (share_id, seq)
			)`,
			`CREATE INDEX share_link_paths_path ON share_link_paths (path)`,
		),
		migrate.Migration{Name: "shares/002_secret", Up: func(ctx context.Context, tx *sql.Tx) error {
			if _, err := tx.ExecContext(ctx, `CREATE TABLE share_secret (
				id INTEGER PRIMARY KEY CHECK (id = 1),
				key BLOB NOT NULL
			)`); err != nil {
				return err
			}
			key := make([]byte, 32)
			if _, err := rand.Read(key); err != nil {
				return err
			}
			_, err := tx.ExecContext(ctx, `INSERT INTO share_secret (id, key) VALUES (1, ?)`, key)
			return err
		}},
		migrate.SQL("shares/003_message",
			`ALTER TABLE share_links ADD COLUMN message TEXT NOT NULL DEFAULT ''`,
		),
		// The token stays in the database the way the office secret and the
		// ArrowLoop token do, and never goes out through the API.
		migrate.SQL("shares/004_targets",
			`CREATE TABLE share_targets (
				id TEXT PRIMARY KEY,
				kind TEXT NOT NULL,
				address TEXT NOT NULL,
				account TEXT NOT NULL,
				token TEXT NOT NULL,
				is_default INTEGER NOT NULL,
				created_at INTEGER NOT NULL
			)`,
			// A link keeps the kind and name of its target, so the list can
			// still say where it went after the target is gone.
			`ALTER TABLE share_links ADD COLUMN target_id TEXT NOT NULL DEFAULT ''`,
			`ALTER TABLE share_links ADD COLUMN target_kind TEXT NOT NULL DEFAULT ''`,
			`ALTER TABLE share_links ADD COLUMN target_name TEXT NOT NULL DEFAULT ''`,
			`ALTER TABLE share_links ADD COLUMN external_url TEXT NOT NULL DEFAULT ''`,
			`ALTER TABLE share_links ADD COLUMN external_ref TEXT NOT NULL DEFAULT ''`,
			`ALTER TABLE share_links ADD COLUMN job_id TEXT NOT NULL DEFAULT ''`,
		),
		// The own server becomes a row like the others, so it can be removed
		// and connected again. Created at zero keeps it first.
		migrate.SQL("shares/005_own_target",
			`INSERT INTO share_targets (id, kind, address, account, token, is_default, created_at)
				VALUES ('own', 'own', '', '', '', 0, 0)`,
		),
	)
}
