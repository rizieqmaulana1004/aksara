// Command api runs the Novelovia Fase 1 backend HTTP server.
package main

import (
	"context"
	"database/sql"
	"fmt"
	"log"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	_ "github.com/jackc/pgx/v5/stdlib"

	"novelovia/backend/internal/app"
	"novelovia/backend/internal/config"
	"novelovia/backend/internal/migrate"
)

func main() {
	if err := run(); err != nil {
		log.Fatalf("novelovia api: %v", err)
	}
}

func run() error {
	if err := config.LoadDotEnv(); err != nil {
		return err
	}
	cfg, err := config.Load()
	if err != nil {
		return err
	}
	ctx := context.Background()
	poolCfg, err := poolConfig(cfg.DatabaseURL)
	if err != nil {
		return fmt.Errorf("connect database: %w", err)
	}
	pool, err := pgxpool.NewWithConfig(ctx, poolCfg)
	if err != nil {
		return fmt.Errorf("connect database: %w", err)
	}
	defer pool.Close()
	// Bounded startup ping: with an unreachable database the old
	// context.Background() ping hung forever and the API simply
	// never came up ("loading" with no error anywhere).
	pingCtx, cancelPing := context.WithTimeout(ctx, 10*time.Second)
	err = pool.Ping(pingCtx)
	cancelPing()
	if err != nil {
		return fmt.Errorf("ping database: %w", err)
	}
	// The reused coin package works on *sql.DB via the pgx stdlib driver.
	sqlDB, err := sql.Open("pgx", cfg.DatabaseURL)
	if err != nil {
		return fmt.Errorf("open coin db: %w", err)
	}
	defer sqlDB.Close()
	// Bound the second pool too: database/sql defaults to unlimited
	// open connections, so app pool + coin pool together could
	// exhaust a small managed-Postgres connection budget (the
	// failure then looks like random slow/failed requests).
	sqlDB.SetMaxOpenConns(5)
	sqlDB.SetMaxIdleConns(2)
	sqlDB.SetConnMaxIdleTime(5 * time.Minute)
	sqlDB.SetConnMaxLifetime(30 * time.Minute)

	if cfg.AutoMigrate {
		applied, err := migrate.Up(ctx, pool)
		if err != nil {
			return fmt.Errorf("auto-migrate: %w", err)
		}
		if len(applied) > 0 {
			log.Printf("novelovia: applied migrations %v", applied)
		}
	}

	srv := &http.Server{
		Addr:    fmt.Sprintf(":%d", cfg.Port),
		Handler: app.New(pool, sqlDB, cfg),
		// ReadHeaderTimeout stays tight (slowloris); Read/Write
		// must cover the slowest legitimate request — a 5MB
		// cover upload or a manuscript export on a poor
		// connection — or the server kills it mid-flight even
		// though the handler context allows 60s
		// (requestTimeoutForPath). Per-request context timeouts
		// still bound handler work.
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       60 * time.Second,
		WriteTimeout:      60 * time.Second,
		IdleTimeout:       60 * time.Second,
		MaxHeaderBytes:    1 << 20,
	}

	errCh := make(chan error, 1)
	go func() {
		log.Printf("novelovia: listening on :%d", cfg.Port)
		errCh <- srv.ListenAndServe()
	}()

	sigCh := make(chan os.Signal, 1)
	signal.Notify(sigCh, syscall.SIGINT, syscall.SIGTERM)
	select {
	case sig := <-sigCh:
		log.Printf("novelovia: %s received, shutting down", sig)
		shutdownCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		return srv.Shutdown(shutdownCtx)
	case err := <-errCh:
		if err == http.ErrServerClosed {
			return nil
		}
		return err
	}
}

// poolConfig parses DATABASE_URL and applies explicit pool bounds.
// pgxpool defaults (MaxConns = max(4, NumCPU), MinConns = 0) meant
// the first request after an idle spell paid a fresh TLS+auth
// handshake to a remote database, and total connections were
// whatever two pools felt like opening. A small warm floor keeps
// the common path fast; the ceiling stays modest for managed
// Postgres connection budgets. A larger pool_max_conns in the
// DSN is honoured; a smaller one is raised to the floor.
func poolConfig(databaseURL string) (*pgxpool.Config, error) {
	cfg, err := pgxpool.ParseConfig(databaseURL)
	if err != nil {
		return nil, err
	}
	if cfg.MaxConns <= 4 {
		cfg.MaxConns = 10
	}
	if cfg.MinConns < 2 {
		cfg.MinConns = 2
	}
	cfg.MaxConnIdleTime = 5 * time.Minute
	cfg.MaxConnLifetime = 30 * time.Minute
	cfg.HealthCheckPeriod = 30 * time.Second
	return cfg, nil
}
