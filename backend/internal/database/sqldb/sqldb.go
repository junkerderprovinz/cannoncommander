package sqldb

import (
	"context"
	"database/sql"
	"fmt"
	"os"
	"path/filepath"
	"sync/atomic"
	"time"

	"github.com/gtsteffaniak/go-logger/logger"
	"github.com/junkerderprovinz/cannoncommander/backend/internal/database/migrate"
	"github.com/junkerderprovinz/cannoncommander/backend/internal/database/sqlitebusy"
	// SQLite driver is imported in driver_cgo.go or driver_nocgo.go based on build tags
)

// SQLStore provides access to the SQLite database
type SQLStore struct {
	db *sql.DB
	// olderBuild is whether a version before 8 opened the file since this
	// one ran on it, armed whether writes take the fingerprint again.
	olderBuild bool
	armed      atomic.Bool
}

// NewSQLStoreOpts configures NewSQLStoreWithOptions.
type NewSQLStoreOpts struct {
	// SkipQuickSetup skips creating the default admin user. Use when users will be
	SkipQuickSetup bool
}

// NewSQLStore creates a new SQLStore and initializes the database
func NewSQLStore(dbPath string) (*SQLStore, bool, error) {
	return NewSQLStoreWithOptions(dbPath, NewSQLStoreOpts{})
}

// NewSQLStoreWithOptions creates a new SQLStore with optional behavior (see NewSQLStoreOpts).
func NewSQLStoreWithOptions(dbPath string, opts NewSQLStoreOpts) (*SQLStore, bool, error) {
	// Check if database exists BEFORE opening it
	existingDb := dbExists(dbPath)

	// Ensure parent directory exists
	dir := filepath.Dir(dbPath)
	if err := os.MkdirAll(dir, 0755); err != nil {
		return nil, existingDb, fmt.Errorf("failed to create database directory: %w", err)
	}

	// Open SQLite database with the appropriate driver.
	// busy_timeout is set in the DSN so every pooled connection honors it.
	// Shared cache is intentionally not used: its table-lock conflicts surface as
	// SQLITE_LOCKED_SHAREDCACHE, which busy_timeout does not wait on, and SQLite
	// discourages the mode. WAL already provides concurrent readers.
	// With WAL, synchronous=NORMAL keeps the file intact through a crash and a
	// power cut only costs the last commits. FULL waits for the disk on every
	// commit, and a job writes several per item.
	// A transaction takes the write lock when it begins. One that read first
	// would otherwise sit on a stale snapshot once another connection
	// committed, and SQLite refuses its write at once (SQLITE_BUSY_SNAPSHOT)
	// instead of waiting out busy_timeout.
	dsn := fmt.Sprintf("file:%s?mode=rwc&_journal_mode=WAL&_synchronous=NORMAL&_txlock=immediate", dbPath)
	db, err := sql.Open(SqliteDriver, sqlitebusy.WithBusyTimeout(dsn))
	if err != nil {
		return nil, existingDb, fmt.Errorf("failed to open database: %w", err)
	}

	// Configure connection pool
	db.SetMaxOpenConns(25)
	db.SetMaxIdleConns(5)
	db.SetConnMaxLifetime(5 * time.Minute)

	// Enable foreign keys
	_, err = db.Exec("PRAGMA foreign_keys = ON")
	if err != nil {
		db.Close()
		return nil, existingDb, fmt.Errorf("failed to enable foreign keys: %w", err)
	}

	// Create schema if needed
	err = createSchema(db)
	if err != nil {
		db.Close()
		return nil, existingDb, err
	}

	// Initialize or check schema version
	err = initializeSchemaVersion(db)
	if err != nil {
		db.Close()
		return nil, existingDb, err
	}

	// Run migrations if needed
	version, err := getSchemaVersion(db)
	if err != nil {
		db.Close()
		return nil, existingDb, err
	}

	armed, err := hasFingerprint(db)
	if err != nil {
		db.Close()
		return nil, existingDb, err
	}

	if version < currentSchemaVersion {
		logger.Infof("Running database migrations from version %d to %d", version, currentSchemaVersion)
		err = runMigrations(db, version)
		if err != nil {
			db.Close()
			return nil, existingDb, err
		}
	}

	if _, err := migrate.Apply(context.Background(), db, migrate.Main); err != nil {
		db.Close()
		return nil, existingDb, err
	}

	store := &SQLStore{db: db, olderBuild: armed && version < currentSchemaVersion}
	store.armed.Store(armed)

	logger.Debugf("SQLite database initialized at %s", dbPath)

	return store, existingDb, nil
}

// Close closes the database connection
func (s *SQLStore) Close() error {
	return s.db.Close()
}

// DB returns the underlying *sql.DB for advanced operations
func (s *SQLStore) DB() *sql.DB {
	return s.db
}

// dbExists checks if a database file exists
func dbExists(path string) bool {
	stat, err := os.Stat(path)
	if err != nil {
		return false
	}
	return stat.Size() > 0
}

// currentTimestamp returns the current Unix timestamp
func currentTimestamp() int64 {
	return time.Now().Unix()
}

// BeginTx starts a new transaction
func (s *SQLStore) BeginTx() (*sql.Tx, error) {
	return s.db.Begin()
}
