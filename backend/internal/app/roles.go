package app

// Roles are automatic, derived from activity (Maulana, 2026-12-13):
// there is no "Peran Kamu" activation step anywhere. A user IS a
// writer once they write a book, a translator/editor once they take a
// job or contract, an illustrator once they have a portfolio or cover
// work, voice-over once they have a voice profile or audiobook work.
// Partner stays staff-verified (stored capability only). The first
// relevant action auto-grants the stored capability row so existing
// profile/bio surfaces keep working; ownership and contract checks
// remain the real authorization everywhere.

import "context"

// ensureCapability auto-grants a capability on first relevant action.
func (s *server) ensureCapability(ctx context.Context, userID, capability string) error {
	_, err := s.pool.Exec(ctx,
		`INSERT INTO user_capabilities (user_id, capability, bio)
		 VALUES ($1, $2, '')
		 ON CONFLICT (user_id, capability) DO NOTHING`, userID, capability)
	return err
}

// derivedCapabilities unions stored capabilities with activity-derived
// ones. Bio/created_at come from the stored row when present. Every
// public worker profile counts on its own — worker_profiles
// (editor/translator), voice_profiles, illustrator_profiles — so a
// profile that exists without its stored capability row (legacy data,
// seeds, manual repair) still reads Active everywhere this feeds:
// /me roles (Studio hub), /me/capabilities, and the public profile.
func (s *server) derivedCapabilities(ctx context.Context, userID string) ([]capability, error) {
	rows, err := s.pool.Query(ctx, `
		WITH derived(capability) AS (
		  SELECT 'translator' WHERE EXISTS (
		    SELECT 1 FROM contracts WHERE worker_id = $1 AND type = 'translation')
		    OR EXISTS (SELECT 1 FROM job_bids b
		                JOIN marketplace_jobs j ON j.id = b.job_id
		               WHERE b.bidder_id = $1 AND j.type = 'translation')
		    OR EXISTS (SELECT 1 FROM worker_profiles
		                WHERE user_id = $1 AND capability = 'translator')
		  UNION
		  SELECT 'editor' WHERE EXISTS (
		    SELECT 1 FROM contracts WHERE worker_id = $1 AND type = 'editor')
		    OR EXISTS (SELECT 1 FROM job_bids b
		                JOIN marketplace_jobs j ON j.id = b.job_id
		               WHERE b.bidder_id = $1 AND j.type = 'editor')
		    OR EXISTS (SELECT 1 FROM worker_profiles
		                WHERE user_id = $1 AND capability = 'editor')
		  UNION
		  SELECT 'illustrator' WHERE EXISTS (
		    SELECT 1 FROM illustrator_profiles WHERE user_id = $1)
		    OR EXISTS (SELECT 1 FROM cover_bids WHERE bidder_id = $1)
		    OR EXISTS (SELECT 1 FROM cover_contracts WHERE illustrator_id = $1)
		  UNION
		  SELECT 'voice_over' WHERE EXISTS (
		    SELECT 1 FROM voice_profiles WHERE user_id = $1)
		    OR EXISTS (SELECT 1 FROM audiobook_applications WHERE applicant_id = $1)
		    OR EXISTS (SELECT 1 FROM audiobook_projects WHERE voice_actor_id = $1)
		),
		all_caps AS (
		  SELECT capability FROM derived
		  UNION
		  SELECT capability FROM user_capabilities WHERE user_id = $1
		)
		SELECT a.capability, COALESCE(uc.bio, ''),
		       COALESCE(uc.created_at, now())
		  FROM all_caps a
		  LEFT JOIN user_capabilities uc
		    ON uc.user_id = $1 AND uc.capability = a.capability
		 ORDER BY a.capability`, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	caps := []capability{}
	for rows.Next() {
		var c capability
		if err := rows.Scan(&c.Capability, &c.Bio, &c.CreatedAt); err != nil {
			return nil, err
		}
		caps = append(caps, c)
	}
	return caps, rows.Err()
}

// derivedRoles is the display role list: staff keep their staff role;
// writer once a book exists (or the stored author role), reader
// otherwise; plus every derived/stored capability.
func (s *server) derivedRoles(ctx context.Context, u user) ([]string, error) {
	roles := []string{}
	if isAdmin(u) {
		// Console-only staff (Batch B): no reader/author/role-
		// studio identities, whatever legacy activity exists.
		return []string{u.Role}, nil
	} else {
		var hasBook bool
		if err := s.pool.QueryRow(ctx,
			`SELECT EXISTS (SELECT 1 FROM novels WHERE author_id = $1)`,
			u.ID).Scan(&hasBook); err != nil {
			return nil, err
		}
		if hasBook || u.Role == "author" {
			roles = append(roles, "author")
		} else {
			roles = append(roles, "reader")
		}
	}
	caps, err := s.derivedCapabilities(ctx, u.ID)
	if err != nil {
		return nil, err
	}
	for _, c := range caps {
		roles = append(roles, c.Capability)
	}
	return roles, nil
}
