package main

import (
	"testing"
	"time"
)

// Pool bounds: warm floor so the first request after idle does not
// pay a fresh remote handshake, modest ceiling for managed
// Postgres budgets, larger DSN value honoured.
func TestPoolConfigBounds(t *testing.T) {
	cfg, err := poolConfig("postgres://user:pass@localhost:5432/db")
	if err != nil {
		t.Fatalf("poolConfig: %v", err)
	}
	if cfg.MaxConns < 10 || cfg.MinConns < 2 {
		t.Errorf("MaxConns=%d MinConns=%d, want >=10/>=2", cfg.MaxConns, cfg.MinConns)
	}
	if cfg.MaxConnIdleTime != 5*time.Minute || cfg.HealthCheckPeriod != 30*time.Second {
		t.Errorf("idle=%v health=%v", cfg.MaxConnIdleTime, cfg.HealthCheckPeriod)
	}
	big, err := poolConfig("postgres://user:pass@localhost:5432/db?pool_max_conns=25")
	if err != nil {
		t.Fatalf("poolConfig big: %v", err)
	}
	if big.MaxConns != 25 {
		t.Errorf("DSN pool_max_conns=25 became %d", big.MaxConns)
	}
	if _, err := poolConfig("://not a url"); err == nil {
		t.Error("poolConfig accepted a malformed DSN")
	}
}
