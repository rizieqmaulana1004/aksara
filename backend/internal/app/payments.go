package app

// Coin purchases (migration 000042): packages -> order -> provider
// checkout -> webhook/sandbox settlement -> ledger grant.
//
// Providers:
//   - midtrans: real Snap integration. Transaction creation is
//     server-side (POST /snap/v1/transactions, Basic auth with the
//     server key from MIDTRANS_SERVER_KEY — env only, never in code
//     or the repo); the snap_token/redirect_url are stored on the
//     order. Webhook notifications are verified with Midtrans'
//     SHA512(order_id+status_code+gross_amount+server_key)
//     signature, and coins are granted ONLY on settlement, or
//     capture with fraud_status=accept. pending/deny/expire/cancel
//     update the order status without granting.
//   - sandbox: local no-money mode used when no Midtrans key is
//     configured. Checkout is a frontend page that calls
//     POST /coins/orders/{id}/sandbox-pay. Responses carry
//     provider="sandbox", mode="sandbox" so the UI can label it
//     clearly as a simulation.
//   - xendit: stub. Selecting it without a key (or at all, until
//     the integration lands) errors clearly instead of pretending.
//
// Settlement is idempotent per order: the purchase ledger grant key
// is purchase:order:{id} and the order row is locked, so replayed
// webhooks / double sandbox-pay grant exactly once. The client only
// ever sends a package_id — coins and price are snapshotted from
// coin_packages server-side.

import (
	"bytes"
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"crypto/sha512"
	"crypto/subtle"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"math"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"novelovia/backend/internal/coins"
)

var (
	errPaymentNotConfigured = errors.New("payments: provider not configured")
	errOrderNotPayable      = errors.New("payments: order is not payable")
)

// --- Provider abstraction -------------------------------------------------

type checkoutResult struct {
	CheckoutURL  string
	SnapToken    string
	Instructions string
}

type paymentProvider interface {
	Name() string
	// Mode is "sandbox" or "live" for UI labelling.
	Mode() string
	CreateCheckout(ctx context.Context, order coinOrder, buyerName, buyerEmail string) (checkoutResult, error)
}

func (s *server) paymentProvider() paymentProvider {
	switch s.cfg.PaymentProvider {
	case "midtrans":
		return &midtransProvider{
			serverKey:  s.cfg.MidtransServerKey,
			production: s.cfg.MidtransIsProduction,
			client:     &http.Client{Timeout: 15 * time.Second},
		}
	case "xendit":
		return &xenditStubProvider{secretKey: s.cfg.XenditSecretKey}
	default:
		return &sandboxProvider{frontendBaseURL: s.cfg.FrontendBaseURL}
	}
}

// sandboxProvider: local simulation, no external calls.
type sandboxProvider struct{ frontendBaseURL string }

func (p *sandboxProvider) Name() string { return "sandbox" }
func (p *sandboxProvider) Mode() string { return "sandbox" }
func (p *sandboxProvider) CreateCheckout(_ context.Context, order coinOrder, _, _ string) (checkoutResult, error) {
	return checkoutResult{
		CheckoutURL:  p.frontendBaseURL + "/coins/checkout/" + order.ID,
		Instructions: "Mode sandbox lokal: tidak ada uang asli. Selesaikan pembayaran simulasi di halaman checkout.",
	}, nil
}

// xenditStubProvider fails loudly: no fake checkout, ever.
type xenditStubProvider struct{ secretKey string }

func (p *xenditStubProvider) Name() string { return "xendit" }
func (p *xenditStubProvider) Mode() string { return "live" }
func (p *xenditStubProvider) CreateCheckout(_ context.Context, _ coinOrder, _, _ string) (checkoutResult, error) {
	if p.secretKey == "" {
		return checkoutResult{}, fmt.Errorf("%w: XENDIT_SECRET_KEY is empty", errPaymentNotConfigured)
	}
	return checkoutResult{}, fmt.Errorf("%w: xendit checkout is not integrated yet", errPaymentNotConfigured)
}

// --- Midtrans Snap --------------------------------------------------------

const (
	midtransSnapSandboxBase    = "https://app.sandbox.midtrans.com"
	midtransSnapProductionBase = "https://app.midtrans.com"
	// Core API hosts for GET /v2/{order_id}/status (status sync).
	midtransAPISandboxBase    = "https://api.sandbox.midtrans.com"
	midtransAPIProductionBase = "https://api.midtrans.com"
)

type midtransProvider struct {
	serverKey  string
	production bool
	client     *http.Client
	// baseURL overrides the Snap host (tests); empty = by production.
	baseURL string
	// apiBaseURL overrides the Core API host (tests).
	apiBaseURL string
}

func (p *midtransProvider) Name() string { return "midtrans" }
func (p *midtransProvider) Mode() string {
	if p.production {
		return "live"
	}
	return "sandbox"
}

func (p *midtransProvider) apiBase() string {
	if p.apiBaseURL != "" {
		return p.apiBaseURL
	}
	if p.production {
		return midtransAPIProductionBase
	}
	return midtransAPISandboxBase
}

func (p *midtransProvider) snapBase() string {
	if p.baseURL != "" {
		return p.baseURL
	}
	if p.production {
		return midtransSnapProductionBase
	}
	return midtransSnapSandboxBase
}

// CreateCheckout creates a Snap transaction server-side and returns
// its token + redirect URL. gross_amount is the order's snapshotted
// IDR price; order_id is our provider_ref (unique, <= 50 chars).
func (p *midtransProvider) CreateCheckout(ctx context.Context, order coinOrder, buyerName, buyerEmail string) (checkoutResult, error) {
	if p.serverKey == "" {
		return checkoutResult{}, fmt.Errorf("%w: MIDTRANS_SERVER_KEY is empty", errPaymentNotConfigured)
	}
	payload := map[string]any{
		"transaction_details": map[string]any{
			"order_id":     order.ProviderRef,
			"gross_amount": order.PriceIDR,
		},
		"item_details": []map[string]any{{
			"id":       "novelovia-coins",
			"price":    order.PriceIDR,
			"quantity": 1,
			"name":     fmt.Sprintf("%d Koin Novelovia", order.Coins),
		}},
		"customer_details": map[string]any{
			"first_name": buyerName,
			"email":      buyerEmail,
		},
	}
	raw, err := json.Marshal(payload)
	if err != nil {
		return checkoutResult{}, err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost,
		p.snapBase()+"/snap/v1/transactions", bytes.NewReader(raw))
	if err != nil {
		return checkoutResult{}, err
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Accept", "application/json")
	req.Header.Set("Authorization", "Basic "+
		base64.StdEncoding.EncodeToString([]byte(p.serverKey+":")))

	resp, err := p.client.Do(req)
	if err != nil {
		return checkoutResult{}, fmt.Errorf("midtrans snap create: %w", err)
	}
	defer resp.Body.Close()
	body, err := io.ReadAll(io.LimitReader(resp.Body, 64<<10))
	if err != nil {
		return checkoutResult{}, err
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		// Body may echo request details; log server-side only,
		// the client gets a generic provider error.
		log.Printf("novelovia: midtrans snap create failed: status=%d body=%s",
			resp.StatusCode, truncateForLog(body))
		return checkoutResult{}, fmt.Errorf("midtrans snap create: HTTP %d", resp.StatusCode)
	}
	var snap struct {
		Token       string `json:"token"`
		RedirectURL string `json:"redirect_url"`
	}
	if err := json.Unmarshal(body, &snap); err != nil {
		return checkoutResult{}, fmt.Errorf("midtrans snap create: decode: %w", err)
	}
	if snap.Token == "" || snap.RedirectURL == "" {
		return checkoutResult{}, errors.New("midtrans snap create: empty token/redirect_url")
	}
	return checkoutResult{
		CheckoutURL:  snap.RedirectURL,
		SnapToken:    snap.Token,
		Instructions: "Selesaikan pembayaran di halaman Midtrans. Koin masuk otomatis setelah pembayaran terkonfirmasi.",
	}, nil
}

func truncateForLog(b []byte) string {
	const max = 512
	if len(b) > max {
		return string(b[:max]) + "…"
	}
	return string(b)
}

// midtransSignature is Midtrans' notification signature:
// SHA512(order_id + status_code + gross_amount + server_key), hex.
// gross_amount must be the exact string from the notification
// (e.g. "15000.00"), never a reformatted number.
func midtransSignature(orderID, statusCode, grossAmount, serverKey string) string {
	sum := sha512.Sum512([]byte(orderID + statusCode + grossAmount + serverKey))
	return hex.EncodeToString(sum[:])
}

func verifyMidtransSignature(orderID, statusCode, grossAmount, serverKey, signature string) bool {
	if serverKey == "" || signature == "" {
		return false
	}
	expected := midtransSignature(orderID, statusCode, grossAmount, serverKey)
	return subtle.ConstantTimeCompare(
		[]byte(strings.ToLower(signature)), []byte(expected)) == 1
}

// midtransOutcome maps a notification to an order outcome. Coins are
// granted ONLY for "paid": settlement, or capture accepted by fraud
// screening. Everything else is a status update without a grant.
func midtransOutcome(transactionStatus, fraudStatus string) string {
	switch transactionStatus {
	case "settlement":
		return "paid"
	case "capture":
		if fraudStatus == "accept" {
			return "paid"
		}
		if fraudStatus == "deny" {
			return "failed"
		}
		return "pending" // challenge: awaiting review
	case "pending", "authorize":
		return "pending"
	case "deny", "cancel", "failure":
		return "failed"
	case "expire":
		return "expired"
	case "refund", "partial_refund":
		return "refunded"
	}
	return "ignore"
}

var errMidtransNotFound = errors.New("payments: midtrans transaction not found")

// fetchTransactionStatus calls Midtrans Core API
// GET /v2/{order_id}/status with Basic auth (server key). This is
// the pull counterpart of the webhook: on localhost the webhook
// can never arrive, so the owner's browser asks us to sync.
// A transaction Midtrans does not know yet (Snap opened, no payment
// method chosen) is errMidtransNotFound, not a failure.
func (p *midtransProvider) fetchTransactionStatus(ctx context.Context, providerRef string) (midtransNotification, error) {
	var notif midtransNotification
	if p.serverKey == "" {
		return notif, fmt.Errorf("%w: MIDTRANS_SERVER_KEY is empty", errPaymentNotConfigured)
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet,
		p.apiBase()+"/v2/"+providerRef+"/status", nil)
	if err != nil {
		return notif, err
	}
	req.Header.Set("Accept", "application/json")
	req.Header.Set("Authorization", "Basic "+
		base64.StdEncoding.EncodeToString([]byte(p.serverKey+":")))
	resp, err := p.client.Do(req)
	if err != nil {
		return notif, fmt.Errorf("midtrans status: %w", err)
	}
	defer resp.Body.Close()
	body, err := io.ReadAll(io.LimitReader(resp.Body, 64<<10))
	if err != nil {
		return notif, err
	}
	if resp.StatusCode == http.StatusNotFound {
		return notif, errMidtransNotFound
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		log.Printf("novelovia: midtrans status failed: status=%d body=%s",
			resp.StatusCode, truncateForLog(body))
		return notif, fmt.Errorf("midtrans status: HTTP %d", resp.StatusCode)
	}
	if err := json.Unmarshal(body, &notif); err != nil {
		return notif, fmt.Errorf("midtrans status: decode: %w", err)
	}
	// Midtrans also reports unknown transactions as HTTP 200 with
	// status_code 404 in the body.
	if notif.StatusCode == "404" || notif.TransactionStatus == "" {
		return notif, errMidtransNotFound
	}
	return notif, nil
}

// validateMidtransStatus checks a status-API response against the
// order snapshot before any state change: same order_id, signature
// valid when present (the direct TLS+Basic-auth call is already
// trusted, but a present signature must never be wrong), and
// gross_amount equal to the snapshotted price.
func validateMidtransStatus(notif midtransNotification, order coinOrder, serverKey string) error {
	if notif.OrderID != order.ProviderRef {
		return errors.New("payments: midtrans status order_id mismatch")
	}
	if notif.SignatureKey != "" &&
		!verifyMidtransSignature(notif.OrderID, notif.StatusCode,
			notif.GrossAmount, serverKey, notif.SignatureKey) {
		return errors.New("payments: midtrans status signature mismatch")
	}
	if amount, ok := parseGrossAmountIDR(notif.GrossAmount); !ok || amount != order.PriceIDR {
		return errors.New("payments: midtrans status amount mismatch")
	}
	return nil
}

// parseGrossAmountIDR parses Midtrans' gross_amount ("15000.00")
// into whole rupiah for comparison with the order snapshot.
func parseGrossAmountIDR(raw string) (int64, bool) {
	f, err := strconv.ParseFloat(strings.TrimSpace(raw), 64)
	if err != nil || f < 0 || math.IsNaN(f) || math.IsInf(f, 0) {
		return 0, false
	}
	return int64(math.Round(f)), true
}

// --- Packages & orders ----------------------------------------------------

type coinPackage struct {
	ID        string `json:"id"`
	Code      string `json:"code"`
	NameID    string `json:"name_id"`
	NameEN    string `json:"name_en"`
	Coins     int    `json:"coins"`
	PriceIDR  int64  `json:"price_idr"`
	Currency  string `json:"currency"`
	SortOrder int    `json:"sort_order"`
}

type coinOrder struct {
	ID          string          `json:"id"`
	UserID      string          `json:"user_id,omitempty"`
	UserName    string          `json:"user_name,omitempty"`
	PackageID   *string         `json:"package_id"`
	Coins       int             `json:"coins"`
	PriceIDR    int64           `json:"price_idr"`
	Currency    string          `json:"currency"`
	Provider    string          `json:"provider"`
	ProviderRef string          `json:"provider_ref"`
	Status      string          `json:"status"`
	PaidAt      *time.Time      `json:"paid_at"`
	RefundedAt  *time.Time      `json:"refunded_at"`
	CreatedAt   time.Time       `json:"created_at"`
	UpdatedAt   time.Time       `json:"updated_at"`
	metadata    json.RawMessage `json:"-"`
}

// checkoutFields extracts the stored Snap token / redirect URL.
func (o coinOrder) checkoutFields() (snapToken, redirectURL string) {
	var meta struct {
		SnapToken   string `json:"snap_token"`
		RedirectURL string `json:"redirect_url"`
	}
	_ = json.Unmarshal(o.metadata, &meta)
	return meta.SnapToken, meta.RedirectURL
}

const coinOrderCols = `o.id::text, o.user_id::text, o.package_id::text,
	o.coins, o.price_idr, o.currency, o.provider, o.provider_ref,
	o.status, o.paid_at, o.refunded_at, o.created_at, o.updated_at, o.metadata`

func scanCoinOrder(row pgx.Row) (coinOrder, error) {
	var o coinOrder
	err := row.Scan(&o.ID, &o.UserID, &o.PackageID, &o.Coins, &o.PriceIDR,
		&o.Currency, &o.Provider, &o.ProviderRef, &o.Status, &o.PaidAt,
		&o.RefundedAt, &o.CreatedAt, &o.UpdatedAt, &o.metadata)
	return o, err
}

// listCoinPackages: GET /coins/packages (public). Includes the
// active provider/mode so the UI can label sandbox mode clearly and
// load Snap.js with the public client key when Midtrans is on.
func (s *server) listCoinPackages(w http.ResponseWriter, r *http.Request) {
	rows, err := s.pool.Query(r.Context(),
		`SELECT id::text, code, name_id, name_en, coins, price_idr, currency, sort_order
		   FROM coin_packages WHERE is_active
		  ORDER BY sort_order ASC, price_idr ASC`)
	if err != nil {
		s.serverError(w, err)
		return
	}
	defer rows.Close()
	packages := []coinPackage{}
	for rows.Next() {
		var p coinPackage
		if err := rows.Scan(&p.ID, &p.Code, &p.NameID, &p.NameEN, &p.Coins,
			&p.PriceIDR, &p.Currency, &p.SortOrder); err != nil {
			s.serverError(w, err)
			return
		}
		packages = append(packages, p)
	}
	if err := rows.Err(); err != nil {
		s.serverError(w, err)
		return
	}
	provider := s.paymentProvider()
	body := map[string]any{
		"packages": packages,
		"provider": provider.Name(),
		"mode":     provider.Mode(),
		"sandbox":  provider.Mode() == "sandbox",
	}
	if provider.Name() == "midtrans" && s.cfg.MidtransClientKey != "" {
		body["midtrans_client_key"] = s.cfg.MidtransClientKey
	}
	writeJSON(w, http.StatusOK, body)
}

type createCoinOrderBody struct {
	PackageID      string `json:"package_id"`
	IdempotencyKey string `json:"idempotency_key"`
}

// createCoinOrder: POST /coins/orders {package_id, idempotency_key?}.
// Creates a pending order snapshotting the package, then asks the
// provider for a checkout. A replayed idempotency_key returns the
// original order (with its stored checkout) instead of a second one.
func (s *server) createCoinOrder(w http.ResponseWriter, r *http.Request) {
	u, _ := userFromContext(r.Context())
	if s.rejectIfSuspended(w, r, u) {
		return
	}
	var body createCoinOrderBody
	if !decodeStrict(w, r, &body, 4096, false) {
		return
	}
	if !uuidRe.MatchString(body.PackageID) ||
		len(body.IdempotencyKey) > 200 {
		writeError(w, http.StatusBadRequest, "invalid_body")
		return
	}
	provider := s.paymentProvider()
	// Fail before creating anything when the provider cannot charge:
	// a pending order that can never be paid is worse than an error.
	if provider.Name() == "midtrans" && s.cfg.MidtransServerKey == "" {
		writeError(w, http.StatusServiceUnavailable, "payment_not_configured")
		return
	}
	if provider.Name() == "xendit" {
		writeError(w, http.StatusServiceUnavailable, "payment_not_configured")
		return
	}
	ctx := r.Context()

	if body.IdempotencyKey != "" {
		existing, err := scanCoinOrder(s.pool.QueryRow(ctx,
			`SELECT `+coinOrderCols+` FROM coin_orders o
			  WHERE o.user_id = $1 AND o.idempotency_key = $2`,
			u.ID, body.IdempotencyKey))
		if err == nil {
			s.writeOrderCheckout(w, existing, http.StatusOK)
			return
		}
		if !errors.Is(err, pgx.ErrNoRows) {
			s.serverError(w, err)
			return
		}
	}

	var pkg coinPackage
	err := s.pool.QueryRow(ctx,
		`SELECT id::text, code, name_id, name_en, coins, price_idr, currency, sort_order
		   FROM coin_packages WHERE id = $1 AND is_active`, body.PackageID).
		Scan(&pkg.ID, &pkg.Code, &pkg.NameID, &pkg.NameEN, &pkg.Coins,
			&pkg.PriceIDR, &pkg.Currency, &pkg.SortOrder)
	if errors.Is(err, pgx.ErrNoRows) {
		writeError(w, http.StatusNotFound, "package_not_found")
		return
	}
	if err != nil {
		s.serverError(w, err)
		return
	}

	orderID, err := newFamilyID() // UUIDv4, same helper as auth families
	if err != nil {
		s.serverError(w, err)
		return
	}
	providerRef := orderID
	if provider.Name() == "midtrans" {
		// Midtrans order_id: unique, max 50 chars.
		providerRef = "NVL-" + strings.ReplaceAll(orderID, "-", "")
	}
	idempotencyKey := body.IdempotencyKey
	if idempotencyKey == "" {
		idempotencyKey = "order:" + orderID
	}
	order, err := scanCoinOrder(s.pool.QueryRow(ctx,
		`INSERT INTO coin_orders
		   (id, user_id, package_id, coins, price_idr, currency,
		    provider, provider_ref, idempotency_key)
		 VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
		 RETURNING id::text, user_id::text, package_id::text, coins,
		   price_idr, currency, provider, provider_ref, status, paid_at,
		   refunded_at, created_at, updated_at, metadata`,
		orderID, u.ID, pkg.ID, pkg.Coins, pkg.PriceIDR, pkg.Currency,
		provider.Name(), providerRef, idempotencyKey))
	if err != nil {
		s.serverError(w, err)
		return
	}

	checkout, err := provider.CreateCheckout(ctx, order, u.DisplayName, u.Email)
	if err != nil {
		// The order can never be paid through this checkout; close
		// it so it does not linger as a payable pending row.
		_, _ = s.pool.Exec(ctx,
			`UPDATE coin_orders SET status = 'failed', updated_at = now()
			  WHERE id = $1 AND status = 'pending'`, order.ID)
		if errors.Is(err, errPaymentNotConfigured) {
			writeError(w, http.StatusServiceUnavailable, "payment_not_configured")
			return
		}
		log.Printf("novelovia: payment checkout failed: provider=%s order=%s err=%v",
			provider.Name(), order.ID, err)
		writeError(w, http.StatusBadGateway, "payment_provider_error")
		return
	}
	if checkout.SnapToken != "" || checkout.CheckoutURL != "" {
		meta, _ := json.Marshal(map[string]any{
			"snap_token": checkout.SnapToken, "redirect_url": checkout.CheckoutURL,
		})
		if _, err := s.pool.Exec(ctx,
			`UPDATE coin_orders SET metadata = $2::jsonb, updated_at = now()
			  WHERE id = $1`, order.ID, string(meta)); err != nil {
			s.serverError(w, err)
			return
		}
		order.metadata = meta
	}
	s.writeOrderCheckout(w, order, http.StatusCreated)
}

// writeOrderCheckout renders the create/replay order response.
func (s *server) writeOrderCheckout(w http.ResponseWriter, order coinOrder, status int) {
	snapToken, redirectURL := order.checkoutFields()
	checkoutURL := redirectURL
	instructions := ""
	if order.Provider == "sandbox" {
		checkoutURL = s.cfg.FrontendBaseURL + "/coins/checkout/" + order.ID
		instructions = "Mode sandbox lokal: tidak ada uang asli. Selesaikan pembayaran simulasi di halaman checkout."
	} else if order.Provider == "midtrans" {
		instructions = "Selesaikan pembayaran di halaman Midtrans. Koin masuk otomatis setelah pembayaran terkonfirmasi."
	}
	// Mode follows the ORDER's provider, not today's config: an
	// idempotent replay after a config change must not relabel a
	// sandbox order as live (or vice versa).
	mode := "sandbox"
	if order.Provider == "midtrans" && s.cfg.MidtransIsProduction {
		mode = "live"
	}
	body := map[string]any{
		"order_id":     order.ID,
		"order":        order,
		"provider":     order.Provider,
		"mode":         mode,
		"sandbox":      mode == "sandbox",
		"checkout_url": checkoutURL,
		"instructions": instructions,
	}
	if snapToken != "" {
		body["snap_token"] = snapToken
	}
	writeJSON(w, status, body)
}

// settleOrderPaid marks an order paid and grants its coins exactly
// once (order row lock + purchase:order:{id} ledger key). Already
// paid/refunded orders return granted=false with the current
// balance; failed/expired orders are errOrderNotPayable.
func (s *server) settleOrderPaid(ctx context.Context, orderID string) (order coinOrder, balance int64, granted bool, err error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return order, 0, false, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	order, err = scanCoinOrder(tx.QueryRow(ctx,
		`SELECT `+coinOrderCols+` FROM coin_orders o WHERE o.id = $1 FOR UPDATE`, orderID))
	if err != nil {
		return order, 0, false, err
	}
	switch order.Status {
	case "paid", "refunded":
		balance, err = coinBalance(ctx, tx, order.UserID)
		if err != nil {
			return order, 0, false, err
		}
		return order, balance, false, tx.Commit(ctx)
	case "pending":
		// fall through to settlement
	default:
		return order, 0, false, errOrderNotPayable
	}
	if _, err := tx.Exec(ctx,
		`UPDATE coin_orders SET status = 'paid', paid_at = now(), updated_at = now()
		  WHERE id = $1`, order.ID); err != nil {
		return order, 0, false, err
	}
	balance, granted, err = grantCoinsTx(ctx, tx, order.UserID, int64(order.Coins),
		coins.KindPurchase, "purchase:order:"+order.ID, "coin_order", order.ID,
		map[string]any{"provider": order.Provider, "provider_ref": order.ProviderRef,
			"price_idr": order.PriceIDR})
	if err != nil {
		return order, 0, false, err
	}
	if err := tx.Commit(ctx); err != nil {
		return order, 0, false, err
	}
	order.Status = "paid"
	return order, balance, granted, nil
}

// sandboxPayCoinOrder: POST /coins/orders/{id}/sandbox-pay. Only in
// local sandbox mode, only the order's owner. Idempotent.
func (s *server) sandboxPayCoinOrder(w http.ResponseWriter, r *http.Request) {
	u, _ := userFromContext(r.Context())
	if s.cfg.PaymentProvider != "sandbox" {
		writeError(w, http.StatusForbidden, "sandbox_disabled")
		return
	}
	id := chi.URLParam(r, "id")
	if !uuidRe.MatchString(id) {
		writeError(w, http.StatusNotFound, "order_not_found")
		return
	}
	var ownerID, provider string
	err := s.pool.QueryRow(r.Context(),
		`SELECT user_id::text, provider FROM coin_orders WHERE id = $1`, id).
		Scan(&ownerID, &provider)
	if errors.Is(err, pgx.ErrNoRows) || (err == nil && ownerID != u.ID) {
		writeError(w, http.StatusNotFound, "order_not_found")
		return
	}
	if err != nil {
		s.serverError(w, err)
		return
	}
	if provider != "sandbox" {
		writeError(w, http.StatusForbidden, "sandbox_disabled")
		return
	}
	order, balance, granted, err := s.settleOrderPaid(r.Context(), id)
	if errors.Is(err, errOrderNotPayable) {
		writeError(w, http.StatusConflict, "order_not_payable")
		return
	}
	if err != nil {
		s.serverError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"order": order, "balance": balance, "granted": granted,
		"provider": "sandbox", "mode": "sandbox", "sandbox": true,
	})
}

// myCoinOrders: GET /me/coin-orders — own purchase history.
func (s *server) myCoinOrders(w http.ResponseWriter, r *http.Request) {
	u, _ := userFromContext(r.Context())
	limit, ok := parseAdminLimit(w, r, 50, 200)
	if !ok {
		return
	}
	rows, err := s.pool.Query(r.Context(),
		`SELECT `+coinOrderCols+` FROM coin_orders o
		  WHERE o.user_id = $1 ORDER BY o.created_at DESC LIMIT $2`, u.ID, limit)
	if err != nil {
		s.serverError(w, err)
		return
	}
	defer rows.Close()
	orders := []coinOrder{}
	for rows.Next() {
		o, err := scanCoinOrder(rows)
		if err != nil {
			s.serverError(w, err)
			return
		}
		o.UserID = "" // own history; no need to echo it back
		orders = append(orders, o)
	}
	if err := rows.Err(); err != nil {
		s.serverError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"orders": orders})
}

// --- Webhooks -------------------------------------------------------------

// paymentWebhook: POST /payments/webhook/{provider}. Unauthenticated
// by session; authenticity comes from the provider signature only,
// verified before any state change. Always idempotent: Midtrans
// retries notifications, and replays must neither double-grant nor
// downgrade a settled order.
func (s *server) paymentWebhook(w http.ResponseWriter, r *http.Request) {
	provider := chi.URLParam(r, "provider")
	body, err := io.ReadAll(http.MaxBytesReader(w, r.Body, 64<<10))
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid_body")
		return
	}
	switch provider {
	case "midtrans":
		s.midtransWebhook(w, r, body)
	case "xendit":
		s.genericPaymentWebhook(w, r, body)
	default:
		// Includes "sandbox": local mode settles via sandbox-pay,
		// never via an unauthenticated webhook.
		writeError(w, http.StatusNotFound, "not_found")
	}
}

type midtransNotification struct {
	OrderID           string `json:"order_id"`
	StatusCode        string `json:"status_code"`
	GrossAmount       string `json:"gross_amount"`
	SignatureKey      string `json:"signature_key"`
	TransactionStatus string `json:"transaction_status"`
	FraudStatus       string `json:"fraud_status"`
	PaymentType       string `json:"payment_type"`
	TransactionID     string `json:"transaction_id"`
}

func (s *server) midtransWebhook(w http.ResponseWriter, r *http.Request, body []byte) {
	if s.cfg.MidtransServerKey == "" {
		// Fail closed: without the server key no signature can be
		// verified, so no notification can be trusted.
		writeError(w, http.StatusServiceUnavailable, "payment_not_configured")
		return
	}
	var notif midtransNotification
	if err := json.Unmarshal(body, &notif); err != nil || notif.OrderID == "" {
		writeError(w, http.StatusBadRequest, "invalid_body")
		return
	}
	if !verifyMidtransSignature(notif.OrderID, notif.StatusCode,
		notif.GrossAmount, s.cfg.MidtransServerKey, notif.SignatureKey) {
		log.Printf("novelovia: midtrans webhook signature mismatch: order_id=%s", notif.OrderID)
		writeError(w, http.StatusForbidden, "invalid_signature")
		return
	}
	ctx := r.Context()
	order, err := scanCoinOrder(s.pool.QueryRow(ctx,
		`SELECT `+coinOrderCols+` FROM coin_orders o
		  WHERE o.provider = 'midtrans' AND o.provider_ref = $1`, notif.OrderID))
	if errors.Is(err, pgx.ErrNoRows) {
		// Signature is valid, so this really is Midtrans (e.g. a
		// dashboard test notification, or another app's order on a
		// shared account). Acknowledge so it stops retrying.
		log.Printf("novelovia: midtrans webhook for unknown order_id=%s (ignored)", notif.OrderID)
		writeJSON(w, http.StatusOK, map[string]any{"ignored": true})
		return
	}
	if err != nil {
		s.serverError(w, err)
		return
	}
	// The amount Midtrans settled must equal the order snapshot; a
	// mismatch means the notification is not for this order's price.
	if amount, ok := parseGrossAmountIDR(notif.GrossAmount); !ok || amount != order.PriceIDR {
		log.Printf("novelovia: midtrans webhook amount mismatch: order=%s gross=%s snapshot=%d",
			order.ID, notif.GrossAmount, order.PriceIDR)
		writeError(w, http.StatusBadRequest, "amount_mismatch")
		return
	}

	status, _, _, err := s.applyMidtransOutcome(ctx, order, notif, "midtrans_webhook")
	if err != nil {
		s.serverError(w, err)
		return
	}
	if status == "" {
		writeJSON(w, http.StatusOK, map[string]any{"ignored": true})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"status": status})
}

// applyMidtransOutcome is the single settlement path shared by the
// webhook (push) and the owner status sync (pull): paid settles via
// settleOrderPaid (order lock + purchase:order:{id} ledger key, so
// grants happen exactly once however often either path runs),
// refunded claws back, pending/failed/expired only update a pending
// order and never downgrade a settled one. status "" = ignored.
func (s *server) applyMidtransOutcome(ctx context.Context, order coinOrder, notif midtransNotification, source string) (status string, balance int64, granted bool, err error) {
	switch midtransOutcome(notif.TransactionStatus, notif.FraudStatus) {
	case "paid":
		settled, bal, gr, err := s.settleOrderPaid(ctx, order.ID)
		if errors.Is(err, errOrderNotPayable) {
			// Paid for a failed/expired order (e.g. expired
			// locally, settled at Midtrans anyway): money
			// moved, so resurrect to paid and grant — refusing
			// would keep the user's money without coins.
			settled, err = s.forceSettleOrderPaid(ctx, order.ID)
			if err == nil {
				bal, err = coinBalance(ctx, s.pool, order.UserID)
			}
		}
		if err != nil {
			return "", 0, false, err
		}
		return settled.Status, bal, gr, nil
	case "refunded":
		status, err := s.refundOrder(ctx, order.ID, "", source)
		if err != nil {
			return status, 0, false, err
		}
		bal, err := coinBalance(ctx, s.pool, order.UserID)
		return status, bal, false, err
	case "pending", "failed", "expired":
		outcome := midtransOutcome(notif.TransactionStatus, notif.FraudStatus)
		if _, err := s.pool.Exec(ctx,
			`UPDATE coin_orders SET status = $2, updated_at = now()
			  WHERE id = $1 AND status = 'pending'`, order.ID, outcome); err != nil {
			return "", 0, false, err
		}
		// Report the stored status, not the outcome: a settled
		// order must not be reported downgraded.
		var stored string
		if err := s.pool.QueryRow(ctx,
			`SELECT status FROM coin_orders WHERE id = $1`, order.ID).Scan(&stored); err != nil {
			return "", 0, false, err
		}
		bal, err := coinBalance(ctx, s.pool, order.UserID)
		return stored, bal, false, err
	default:
		return "", 0, false, nil
	}
}

// syncCoinOrderStatus: POST /coins/orders/{id}/sync-status (own
// order only). Pulls the transaction status from Midtrans and runs
// it through the exact webhook settlement path — this is what makes
// coins land on localhost, where Midtrans cannot reach the webhook.
// Without a Midtrans key (local sandbox orders) it answers clearly
// that this is sandbox mode and nothing was synced.
func (s *server) syncCoinOrderStatus(w http.ResponseWriter, r *http.Request) {
	u, _ := userFromContext(r.Context())
	id := chi.URLParam(r, "id")
	if !uuidRe.MatchString(id) {
		writeError(w, http.StatusNotFound, "order_not_found")
		return
	}
	ctx := r.Context()
	order, err := scanCoinOrder(s.pool.QueryRow(ctx,
		`SELECT `+coinOrderCols+` FROM coin_orders o WHERE o.id = $1`, id))
	if errors.Is(err, pgx.ErrNoRows) || (err == nil && order.UserID != u.ID) {
		writeError(w, http.StatusNotFound, "order_not_found")
		return
	}
	if err != nil {
		s.serverError(w, err)
		return
	}
	balance, err := coinBalance(ctx, s.pool, u.ID)
	if err != nil {
		s.serverError(w, err)
		return
	}
	if order.Provider != "midtrans" || s.cfg.MidtransServerKey == "" {
		order.UserID = ""
		writeJSON(w, http.StatusOK, map[string]any{
			"order": order, "status": order.Status, "balance": balance,
			"granted": false, "synced": false,
			"provider": order.Provider, "mode": "sandbox", "sandbox": true,
			"message": "Mode sandbox lokal: pembayaran asli belum aktif, status tidak disinkronkan ke Midtrans.",
		})
		return
	}
	mode := "sandbox"
	if s.cfg.MidtransIsProduction {
		mode = "live"
	}
	respond := func(status string, bal int64, granted, synced bool, txStatus string) {
		order.Status = status
		order.UserID = ""
		writeJSON(w, http.StatusOK, map[string]any{
			"order": order, "status": status, "balance": bal,
			"granted": granted, "synced": synced,
			"provider": "midtrans", "mode": mode, "sandbox": mode == "sandbox",
			"transaction_status": txStatus,
		})
	}
	// Already settled: the ledger grant is final, no API call needed.
	if order.Status == "paid" || order.Status == "refunded" {
		respond(order.Status, balance, false, false, "")
		return
	}
	provider := &midtransProvider{
		serverKey:  s.cfg.MidtransServerKey,
		production: s.cfg.MidtransIsProduction,
		client:     &http.Client{Timeout: 15 * time.Second},
	}
	notif, err := provider.fetchTransactionStatus(ctx, order.ProviderRef)
	if errors.Is(err, errMidtransNotFound) {
		// Snap opened but no payment chosen yet: still pending.
		respond(order.Status, balance, false, true, "not_found")
		return
	}
	if err != nil {
		log.Printf("novelovia: midtrans status sync failed: order=%s err=%v", order.ID, err)
		writeError(w, http.StatusBadGateway, "payment_provider_error")
		return
	}
	if err := validateMidtransStatus(notif, order, s.cfg.MidtransServerKey); err != nil {
		log.Printf("novelovia: midtrans status sync rejected: order=%s err=%v", order.ID, err)
		writeError(w, http.StatusBadGateway, "payment_provider_error")
		return
	}
	status, bal, granted, err := s.applyMidtransOutcome(ctx, order, notif, "midtrans_status_sync")
	if errors.Is(err, coins.ErrInsufficientBalance) {
		// Refund clawback blocked; order stays paid (flagged for
		// staff in refundOrder). Not the owner's error to retry.
		respond(status, balance, false, true, notif.TransactionStatus)
		return
	}
	if err != nil {
		s.serverError(w, err)
		return
	}
	if status == "" {
		status, bal = order.Status, balance
	}
	respond(status, bal, granted, true, notif.TransactionStatus)
}

// forceSettleOrderPaid settles a failed/expired order whose payment
// nevertheless arrived (see midtransWebhook). Same idempotent grant.
func (s *server) forceSettleOrderPaid(ctx context.Context, orderID string) (coinOrder, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return coinOrder{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	order, err := scanCoinOrder(tx.QueryRow(ctx,
		`SELECT `+coinOrderCols+` FROM coin_orders o WHERE o.id = $1 FOR UPDATE`, orderID))
	if err != nil {
		return order, err
	}
	if order.Status == "paid" || order.Status == "refunded" {
		return order, tx.Commit(ctx)
	}
	if _, err := tx.Exec(ctx,
		`UPDATE coin_orders SET status = 'paid', paid_at = COALESCE(paid_at, now()),
		        updated_at = now() WHERE id = $1`, order.ID); err != nil {
		return order, err
	}
	if _, _, err := grantCoinsTx(ctx, tx, order.UserID, int64(order.Coins),
		coins.KindPurchase, "purchase:order:"+order.ID, "coin_order", order.ID,
		map[string]any{"provider": order.Provider, "provider_ref": order.ProviderRef,
			"price_idr": order.PriceIDR, "resurrected": true}); err != nil {
		return order, err
	}
	if err := tx.Commit(ctx); err != nil {
		return order, err
	}
	order.Status = "paid"
	return order, nil
}

// refundOrder claws back a paid order's coins (ledger kind refund,
// negative, idempotent per order) and marks it refunded — only when
// the balance still covers the clawback. When it does not, the
// order stays paid and metadata records the failed clawback for
// staff follow-up instead of driving the balance negative or
// erroring the webhook into a retry loop. actorID "" = provider
// webhook (no admin audit row); otherwise the refund is audited in
// the same transaction. Returns the resulting order status.
func (s *server) refundOrder(ctx context.Context, orderID, actorID, source string) (string, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return "", err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	order, err := scanCoinOrder(tx.QueryRow(ctx,
		`SELECT `+coinOrderCols+` FROM coin_orders o WHERE o.id = $1 FOR UPDATE`, orderID))
	if err != nil {
		return "", err
	}
	if order.Status == "refunded" {
		return "refunded", tx.Commit(ctx)
	}
	if order.Status != "paid" {
		return order.Status, errOrderNotPayable
	}
	_, _, err = grantCoinsTx(ctx, tx, order.UserID, -int64(order.Coins),
		coins.KindRefund, "refund:order:"+order.ID, "coin_order", order.ID,
		map[string]any{"provider": order.Provider, "source": source})
	if errors.Is(err, coins.ErrInsufficientBalance) {
		if _, err := tx.Exec(ctx,
			`UPDATE coin_orders
			    SET metadata = metadata || '{"refund_clawback_failed": true}'::jsonb,
			        updated_at = now()
			  WHERE id = $1`, order.ID); err != nil {
			return "", err
		}
		if actorID != "" {
			if err := auditAdminTx(ctx, tx, actorID, "coin_order.refund_failed",
				"coin_order", order.ID,
				map[string]any{"reason": "insufficient_balance", "coins": order.Coins}); err != nil {
				return "", err
			}
		}
		if err := tx.Commit(ctx); err != nil {
			return "", err
		}
		return "paid", coins.ErrInsufficientBalance
	}
	if err != nil {
		return "", err
	}
	if _, err := tx.Exec(ctx,
		`UPDATE coin_orders SET status = 'refunded', refunded_at = now(),
		        updated_at = now() WHERE id = $1`, order.ID); err != nil {
		return "", err
	}
	if actorID != "" {
		if err := auditAdminTx(ctx, tx, actorID, "coin_order.refund",
			"coin_order", order.ID,
			map[string]any{"coins": order.Coins, "price_idr": order.PriceIDR,
				"user_id": order.UserID}); err != nil {
			return "", err
		}
	}
	if err := tx.Commit(ctx); err != nil {
		return "", err
	}
	return "refunded", nil
}

// genericPaymentWebhook is the Xendit stub's webhook: HMAC-SHA256
// (hex, X-Webhook-Signature) over the raw body with
// PAYMENT_WEBHOOK_SECRET, fail-closed without a secret. No Xendit
// orders can be created yet, so this only ever acknowledges.
func (s *server) genericPaymentWebhook(w http.ResponseWriter, r *http.Request, body []byte) {
	secret := s.cfg.PaymentWebhookSecret
	if secret == "" {
		writeError(w, http.StatusServiceUnavailable, "payment_not_configured")
		return
	}
	mac := hmac.New(sha256.New, []byte(secret))
	mac.Write(body)
	expected := hex.EncodeToString(mac.Sum(nil))
	given := strings.ToLower(strings.TrimSpace(r.Header.Get("X-Webhook-Signature")))
	if subtle.ConstantTimeCompare([]byte(given), []byte(expected)) != 1 {
		writeError(w, http.StatusForbidden, "invalid_signature")
		return
	}
	var payload struct {
		ProviderRef string `json:"provider_ref"`
		Status      string `json:"status"`
	}
	if err := json.Unmarshal(body, &payload); err != nil || payload.ProviderRef == "" {
		writeError(w, http.StatusBadRequest, "invalid_body")
		return
	}
	ctx := r.Context()
	order, err := scanCoinOrder(s.pool.QueryRow(ctx,
		`SELECT `+coinOrderCols+` FROM coin_orders o
		  WHERE o.provider = 'xendit' AND o.provider_ref = $1`, payload.ProviderRef))
	if errors.Is(err, pgx.ErrNoRows) {
		writeJSON(w, http.StatusOK, map[string]any{"ignored": true})
		return
	}
	if err != nil {
		s.serverError(w, err)
		return
	}
	switch payload.Status {
	case "paid":
		settled, _, _, err := s.settleOrderPaid(ctx, order.ID)
		if err != nil {
			s.serverError(w, err)
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"status": settled.Status})
	case "failed", "expired":
		if _, err := s.pool.Exec(ctx,
			`UPDATE coin_orders SET status = $2, updated_at = now()
			  WHERE id = $1 AND status = 'pending'`, order.ID, payload.Status); err != nil {
			s.serverError(w, err)
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"status": payload.Status})
	default:
		writeJSON(w, http.StatusOK, map[string]any{"ignored": true})
	}
}

// --- Admin orders / refund / ledger ---------------------------------------

// listAdminCoinOrders: GET /admin/coin-orders?status=&user_id=
// (admin + super_admin). Display names only — account emails stay
// owner-only, like /admin/users.
func (s *server) listAdminCoinOrders(w http.ResponseWriter, r *http.Request) {
	u, _ := userFromContext(r.Context())
	if !requireStaff(w, u) {
		return
	}
	limit, ok := parseAdminLimit(w, r, 50, 200)
	if !ok {
		return
	}
	status := r.URL.Query().Get("status")
	switch status {
	case "", "pending", "paid", "failed", "expired", "refunded":
	default:
		writeError(w, http.StatusBadRequest, "invalid_query")
		return
	}
	userID := r.URL.Query().Get("user_id")
	if userID != "" && !uuidRe.MatchString(userID) {
		writeError(w, http.StatusBadRequest, "invalid_query")
		return
	}
	rows, err := s.pool.Query(r.Context(),
		`SELECT `+coinOrderCols+`, u.display_name
		   FROM coin_orders o JOIN users u ON u.id = o.user_id
		  WHERE ($1 = '' OR o.status = $1)
		    AND ($2 = '' OR o.user_id = $2::uuid)
		  ORDER BY o.created_at DESC LIMIT $3`, status, userID, limit)
	if err != nil {
		s.serverError(w, err)
		return
	}
	defer rows.Close()
	orders := []coinOrder{}
	for rows.Next() {
		var o coinOrder
		if err := rows.Scan(&o.ID, &o.UserID, &o.PackageID, &o.Coins, &o.PriceIDR,
			&o.Currency, &o.Provider, &o.ProviderRef, &o.Status, &o.PaidAt,
			&o.RefundedAt, &o.CreatedAt, &o.UpdatedAt, &o.metadata, &o.UserName); err != nil {
			s.serverError(w, err)
			return
		}
		orders = append(orders, o)
	}
	if err := rows.Err(); err != nil {
		s.serverError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"orders": orders})
}

// refundAdminCoinOrder: POST /admin/coin-orders/{id}/refund
// (super_admin only — it moves an account's balance). Refund only
// when the balance still covers the clawback; audited either way.
func (s *server) refundAdminCoinOrder(w http.ResponseWriter, r *http.Request) {
	u, _ := userFromContext(r.Context())
	if !isSuperAdmin(u) {
		writeError(w, http.StatusForbidden, "forbidden")
		return
	}
	if s.rejectIfSuspended(w, r, u) {
		return
	}
	id := chi.URLParam(r, "id")
	if !uuidRe.MatchString(id) {
		writeError(w, http.StatusNotFound, "order_not_found")
		return
	}
	status, err := s.refundOrder(r.Context(), id, u.ID, "admin")
	if errors.Is(err, pgx.ErrNoRows) {
		writeError(w, http.StatusNotFound, "order_not_found")
		return
	}
	if errors.Is(err, errOrderNotPayable) {
		writeErrorFields(w, http.StatusConflict, "order_not_paid",
			map[string]any{"status": status})
		return
	}
	if errors.Is(err, coins.ErrInsufficientBalance) {
		writeError(w, http.StatusConflict, "insufficient_balance")
		return
	}
	if err != nil {
		s.serverError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"id": id, "status": status})
}

var coinLedgerKinds = map[string]bool{
	"checkin": true, "read_reward": true, "purchase": true,
	"unlock_spend": true, "refund": true, "adjustment": true,
	"penalty": true, "escrow_hold": true, "escrow_release": true,
	"escrow_refund": true, "revenue_share": true, "platform_fee": true,
	"retainer": true, "dispute_hold": true, "dispute_release": true,
	"event_reward": true, "referral_reward": true, "streak_bonus": true,
}

type adminLedgerEntry struct {
	ID           string          `json:"id"`
	UserID       string          `json:"user_id"`
	UserName     string          `json:"user_name"`
	Amount       int64           `json:"amount"`
	Kind         string          `json:"kind"`
	RefType      *string         `json:"ref_type"`
	RefID        *string         `json:"ref_id"`
	BalanceAfter int64           `json:"balance_after"`
	Metadata     json.RawMessage `json:"metadata"`
	CreatedAt    time.Time       `json:"created_at"`
}

// listAdminCoinLedger: GET /admin/coin-ledger?user_id=&kind=
// (super_admin only — full money trail). The read itself is audited.
func (s *server) listAdminCoinLedger(w http.ResponseWriter, r *http.Request) {
	u, _ := userFromContext(r.Context())
	if !isSuperAdmin(u) {
		writeError(w, http.StatusForbidden, "forbidden")
		return
	}
	limit, ok := parseAdminLimit(w, r, 100, 500)
	if !ok {
		return
	}
	userID := r.URL.Query().Get("user_id")
	if userID != "" && !uuidRe.MatchString(userID) {
		writeError(w, http.StatusBadRequest, "invalid_query")
		return
	}
	kind := r.URL.Query().Get("kind")
	if kind != "" && !coinLedgerKinds[kind] {
		writeError(w, http.StatusBadRequest, "invalid_query")
		return
	}
	ctx := r.Context()
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		s.serverError(w, err)
		return
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if err := auditAdminTx(ctx, tx, u.ID, "coin_ledger.read", "coin_ledger", userID,
		map[string]any{"kind": kind, "limit": limit}); err != nil {
		s.serverError(w, err)
		return
	}
	rows, err := tx.Query(ctx,
		`SELECT l.id::text, l.user_id::text, u.display_name, l.amount, l.kind,
		        l.ref_type, l.ref_id, l.balance_after, l.metadata, l.created_at
		   FROM coin_ledger l JOIN users u ON u.id = l.user_id
		  WHERE ($1 = '' OR l.user_id = $1::uuid)
		    AND ($2 = '' OR l.kind = $2)
		  ORDER BY l.created_at DESC, l.id DESC LIMIT $3`, userID, kind, limit)
	if err != nil {
		s.serverError(w, err)
		return
	}
	entries := []adminLedgerEntry{}
	for rows.Next() {
		var e adminLedgerEntry
		if err := rows.Scan(&e.ID, &e.UserID, &e.UserName, &e.Amount, &e.Kind,
			&e.RefType, &e.RefID, &e.BalanceAfter, &e.Metadata, &e.CreatedAt); err != nil {
			rows.Close()
			s.serverError(w, err)
			return
		}
		entries = append(entries, e)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		s.serverError(w, err)
		return
	}
	if err := tx.Commit(ctx); err != nil {
		s.serverError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"entries": entries})
}
