package main

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

type seedState struct {
	ctx     context.Context
	tx      pgx.Tx
	now     time.Time
	led     *ledger
	users   map[string][]string // role -> user ids (5 each)
	novels  []string            // novel ids, parallel to seedNovels
	chapter map[string][]string // novel slug -> chapter ids by number-1
	counts  map[string]int
}

func (s *seedState) dayAgo(days int, hour int) time.Time {
	d := s.now.AddDate(0, 0, -days)
	return time.Date(d.Year(), d.Month(), d.Day(), hour, (days*7)%60, 0, 0, d.Location())
}

func seedAll(ctx context.Context, pool *pgxpool.Pool) error {
	tx, err := pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	s := &seedState{
		ctx: ctx, tx: tx, now: time.Now(),
		users: map[string][]string{}, chapter: map[string][]string{},
		counts: map[string]int{},
	}
	s.led = newLedger(ctx, tx)

	steps := []func() error{
		s.seedUsers, s.seedProfiles, s.seedNovelsAndChapters,
		s.backfillCovers, s.seedCoinsAndUnlocks, s.seedActivity,
		s.seedJobsAndContracts, s.seedCommunity, s.seedEventsListsChat,
		s.seedHero,
	}
	stepNames := []string{"users", "profiles", "novels", "covers", "coins",
		"activity", "jobs", "community", "events/lists/chat", "hero"}
	for i, step := range steps {
		if err := step(); err != nil {
			return fmt.Errorf("step %s: %w", stepNames[i], err)
		}
	}
	if err := s.led.syncBalances(); err != nil {
		return err
	}
	if err := tx.Commit(ctx); err != nil {
		return err
	}
	fmt.Printf("seedall: %d users (5/role x 7 roles), %d novels, %d chapters, %d unlocks, %d jobs, %d posts, %d events\n",
		s.counts["users"], len(seedNovels), s.counts["chapters"], s.counts["unlocks"],
		s.counts["jobs"], s.counts["posts"], s.counts["events"])
	fmt.Printf("seedall: login seed accounts with password %q (emails *@seed.novelovia.local)\n", seedPassword)
	fmt.Println("seedall: idempotent; rerun refreshes in place. Remove with -clean.")
	return nil
}

// --- users -------------------------------------------------------------------

func (s *seedState) seedUsers() error {
	hash, err := passwordHash()
	if err != nil {
		return err
	}
	for i, p := range people {
		email := fmt.Sprintf("seed.%s%d%s", p.role, i%5+1, seedDomain)
		role, accountType := "reader", "reader"
		if p.role != "reader" {
			role, accountType = "author", "creator"
		}
		penName := ""
		if p.role == "author" {
			penName = p.name
		}
		created := s.dayAgo(60-i, 9)
		var id string
		// Collision guard: an existing account with a seed email that
		// is not itself a seed row aborts the whole seed.
		err := s.tx.QueryRow(s.ctx, `
			INSERT INTO users (display_name, full_name, pen_name, username, email,
				password_hash, role, account_type, preferred_language, bio,
				avatar_url, email_verified_at, created_at, updated_at)
			VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$12,$12)
			ON CONFLICT (email) DO UPDATE SET
				display_name = EXCLUDED.display_name, full_name = EXCLUDED.full_name,
				pen_name = EXCLUDED.pen_name, username = EXCLUDED.username,
				role = EXCLUDED.role, account_type = EXCLUDED.account_type,
				bio = EXCLUDED.bio, avatar_url = EXCLUDED.avatar_url,
				email_verified_at = COALESCE(users.email_verified_at, EXCLUDED.email_verified_at),
				updated_at = now()
			WHERE users.email LIKE '%`+seedDomain+`'
			RETURNING id`,
			p.name, p.fullName, penName, p.username, email, hash, role, accountType,
			p.lang, p.bio, avatarSVG(p.name, i), created).Scan(&id)
		if errors.Is(err, pgx.ErrNoRows) {
			return fmt.Errorf("user %s: email exists and is not a seed row; aborting", email)
		}
		if err != nil {
			return fmt.Errorf("user %s: %w", email, err)
		}
		s.users[p.role] = append(s.users[p.role], id)
		s.counts["users"]++

		capability := map[string]string{
			"editor": "editor", "translator": "translator", "voice": "voice_over",
			"illustrator": "illustrator", "partner": "partner",
		}[p.role]
		if capability != "" {
			if _, err := s.tx.Exec(s.ctx, `
				INSERT INTO user_capabilities (user_id, capability, bio)
				VALUES ($1,$2,$3) ON CONFLICT (user_id, capability) DO UPDATE SET bio = EXCLUDED.bio`,
				id, capability, p.bio); err != nil {
				return err
			}
		}
	}
	return nil
}

func (s *seedState) seedProfiles() error {
	editorHeadlines := []string{
		"Editor struktural untuk romansa dan drama", "Editor bahasa, dialog dan ritme",
		"Pendamping outline sampai tamat", "Editor fantasi dan fiksi ilmiah",
		"Editor romansa, ramah penulis pemula",
	}
	translatorHeadlines := []string{
		"Penerjemah ID-EN romansa dan fantasi", "Penerjemah ID-EN misteri dan thriller",
		"Penerjemah EN-ID, humor tetap hidup", "Penerjemah webnovel, konsisten istilah",
		"Penerjemah ID-EN drama dan kontemporer",
	}
	for i, id := range s.users["editor"] {
		if _, err := s.tx.Exec(s.ctx, `
			INSERT INTO worker_profiles (user_id, capability, headline, specialties,
				languages, rate_note, accepting_jobs, turnaround_days, packages, weekly_hours)
			VALUES ($1,'editor',$2,$3,'Indonesia','Bagi hasil + retainer, dibahas di awal',true,$4,$5::jsonb,20)
			ON CONFLICT (user_id, capability) DO UPDATE SET
				headline = EXCLUDED.headline, specialties = EXCLUDED.specialties,
				rate_note = EXCLUDED.rate_note, packages = EXCLUDED.packages`,
			id, editorHeadlines[i], "Struktur alur, konsistensi tokoh, dialog", 3+i,
			`[{"name":"Edit per bab","description":"Edit struktural dan bahasa satu bab","price_coins":150,"unit":"per_chapter"},{"name":"Pendamping bulanan","description":"Editor pendamping novel berjalan","price_coins":800,"unit":"per_month"}]`); err != nil {
			return err
		}
	}
	for i, id := range s.users["translator"] {
		if _, err := s.tx.Exec(s.ctx, `
			INSERT INTO worker_profiles (user_id, capability, headline, specialties,
				languages, rate_note, accepting_jobs, turnaround_days, packages, weekly_hours)
			VALUES ($1,'translator',$2,$3,'Indonesia, Inggris','Per 1.000 kata atau bagi hasil',true,$4,$5::jsonb,25)
			ON CONFLICT (user_id, capability) DO UPDATE SET
				headline = EXCLUDED.headline, specialties = EXCLUDED.specialties,
				rate_note = EXCLUDED.rate_note, packages = EXCLUDED.packages`,
			id, translatorHeadlines[i], "Webnovel, glosarium istilah, dialog natural", 2+i,
			`[{"name":"Terjemahan standar","description":"Per 1.000 kata, revisi satu kali","price_coins":120,"unit":"per_1000_words"}]`); err != nil {
			return err
		}
	}
	voiceRanges := []string{"Mezzo-soprano hangat", "Bariton dalam", "Alto jernih dua bahasa", "Tenor karakter", "Soprano lembut"}
	for i, id := range s.users["voice"] {
		if _, err := s.tx.Exec(s.ctx, `
			INSERT INTO voice_profiles (user_id, languages, sample_note, bio, vocal_range,
				accent, equipment, rate_note, accepting_jobs, turnaround_days, packages, weekly_hours)
			VALUES ($1,ARRAY['id','en'],'Contoh narasi tersedia atas permintaan',$2,$3,'Indonesia standar',
				'Mikrofon kondensor, ruang rekam teredam','Per proyek atau bagi hasil',true,$4,$5::jsonb,15)
			ON CONFLICT (user_id) DO UPDATE SET
				bio = EXCLUDED.bio, vocal_range = EXCLUDED.vocal_range,
				equipment = EXCLUDED.equipment, packages = EXCLUDED.packages`,
			id, people[20+i].bio, voiceRanges[i], 5+i,
			`[{"name":"Audiobook 10 bab","description":"Narasi dan mastering dasar","price_coins":1500,"unit":"per_project"}]`); err != nil {
			return err
		}
	}
	styles := [][]string{
		{"anime", "semi-realistis"}, {"fantasi gelap", "tipografi"}, {"romansa", "pastel"},
		{"minimalis", "logo"}, {"sejarah", "ornamen"},
	}
	for i, id := range s.users["illustrator"] {
		if _, err := s.tx.Exec(s.ctx, `
			INSERT INTO illustrator_profiles (user_id, styles, bio, rate_note,
				accepting_jobs, turnaround_days, packages, weekly_hours)
			VALUES ($1,$2,$3,'Per cover, dua revisi termasuk',true,$4,$5::jsonb,20)
			ON CONFLICT (user_id) DO UPDATE SET
				styles = EXCLUDED.styles, bio = EXCLUDED.bio, packages = EXCLUDED.packages`,
			id, styles[i], people[25+i].bio, 4+i,
			`[{"name":"Cover novel","description":"Satu cover 600x800, dua revisi","price_coins":900,"unit":"per_cover"}]`); err != nil {
			return err
		}
		// Portfolio: typographic sample covers (own generated art).
		for j := 0; j < 3; j++ {
			title := seedNovels[(i*2+j)%len(seedNovels)].title
			var exists bool
			if err := s.tx.QueryRow(s.ctx, `
				SELECT EXISTS (SELECT 1 FROM illustrator_portfolio
				 WHERE user_id = $1 AND title = $2)`, id, "Contoh cover: "+title).Scan(&exists); err != nil {
				return err
			}
			if exists {
				continue
			}
			if _, err := s.tx.Exec(s.ctx, `
				INSERT INTO illustrator_portfolio (user_id, title, image_url, description, created_at)
				VALUES ($1,$2,$3,'Contoh gaya cover tipografis',$4)`,
				id, "Contoh cover: "+title,
				typographicCover(title, people[25+i].name, seedNovels[(i*2+j)%len(seedNovels)].genre, i+j),
				s.dayAgo(20-j, 10)); err != nil {
				return err
			}
		}
	}
	return nil
}

// --- novels ------------------------------------------------------------------

func (s *seedState) seedNovelsAndChapters() error {
	authors := s.users["author"]
	for ni, n := range seedNovels {
		authorID := authors[n.authorIdx]
		authorName := people[5+n.authorIdx].name
		created := s.dayAgo(45-ni*3, 8)
		var novelID string
		err := s.tx.QueryRow(s.ctx, `
			INSERT INTO novels (slug, title, author_id, genre, language, country,
				synopsis, cover_url, status, created_at, updated_at, is_public)
			VALUES ($1,$2,$3,$4,'id','ID',$5,$6,$7,$8,$9,true)
			ON CONFLICT (slug) DO UPDATE SET
				title = EXCLUDED.title, author_id = EXCLUDED.author_id,
				genre = EXCLUDED.genre, synopsis = EXCLUDED.synopsis,
				cover_url = EXCLUDED.cover_url, status = EXCLUDED.status,
				updated_at = EXCLUDED.updated_at, is_public = true
			WHERE novels.slug LIKE 'seed-%'
			RETURNING id`,
			n.slug, n.title, authorID, n.genre, n.synopsis,
			typographicCover(n.title, authorName, n.genre, ni), n.status,
			created, s.dayAgo(ni%5, 19)).Scan(&novelID)
		if errors.Is(err, pgx.ErrNoRows) {
			return fmt.Errorf("novel %s: slug exists and is not a seed row; aborting", n.slug)
		}
		if err != nil {
			return fmt.Errorf("novel %s: %w", n.slug, err)
		}
		s.novels = append(s.novels, novelID)

		// Tags: a few classification facets when present.
		if _, err := s.tx.Exec(s.ctx, `
			INSERT INTO novel_tags (novel_id, tag_id)
			SELECT $1, id FROM tags WHERE slug IN
				('slow-burn','found-family','kota-kecil','sudut-pandang-orang-ketiga','all-ages')
			ON CONFLICT DO NOTHING`, novelID); err != nil {
			// Tag slugs are dashboard-managed; missing tags are fine.
			_ = err
		}

		for c := 1; c <= 12; c++ {
			body := chapterBody(n, c)
			locked := c > 3
			cost := 0
			if locked {
				cost = n.cost
			}
			published := created.AddDate(0, 0, c*3)
			if published.After(s.now) {
				published = s.dayAgo(12-c, 19)
			}
			var chapterID string
			if err := s.tx.QueryRow(s.ctx, `
				INSERT INTO chapters (novel_id, number, title, body, is_locked,
					unlock_cost_coins, is_published, published_at, word_count,
					sort_order, created_at, updated_at, release_notified_at)
				VALUES ($1,$2,$3,$4,$5,$6,true,$7,$8,$2,$7,$7,$7)
				ON CONFLICT (novel_id, number) DO UPDATE SET
					title = EXCLUDED.title, body = EXCLUDED.body,
					is_locked = EXCLUDED.is_locked,
					unlock_cost_coins = EXCLUDED.unlock_cost_coins,
					is_published = true, published_at = EXCLUDED.published_at,
					word_count = EXCLUDED.word_count, updated_at = EXCLUDED.updated_at,
					release_notified_at = EXCLUDED.release_notified_at
				RETURNING id`,
				novelID, c, chapterTitles[c-1], body, locked, cost, published,
				len(strings.Fields(body))).Scan(&chapterID); err != nil {
				return fmt.Errorf("chapter %s/%d: %w", n.slug, c, err)
			}
			s.chapter[n.slug] = append(s.chapter[n.slug], chapterID)
			s.counts["chapters"]++
		}
	}
	return nil
}

// backfillCovers gives every novel without a usable cover a
// typographic one (catalog books included): no cover at all, or a
// legacy generated placeholder (unmarked SVG data URI / /covers/*.svg)
// that the frontend refuses to render as cover art. Marked so
// -clean can revert exactly these; real uploaded/external covers
// and already-marked seed covers are never touched.
func (s *seedState) backfillCovers() error {
	rows, err := s.tx.Query(s.ctx, `
		SELECT n.id, n.title, n.genre, COALESCE(NULLIF(u.pen_name,''), u.display_name)
		  FROM novels n JOIN users u ON u.id = n.author_id
		 WHERE n.deleted_at IS NULL AND (n.cover_url IS NULL OR n.cover_url = ''
		   OR (n.cover_url LIKE 'data:image/svg%' AND n.cover_url NOT LIKE '%seedall-cover%')
		   OR n.cover_url LIKE '%/covers/%.svg%')`)
	if err != nil {
		return err
	}
	type row struct{ id, title, genre, author string }
	var todo []row
	for rows.Next() {
		var r row
		if err := rows.Scan(&r.id, &r.title, &r.genre, &r.author); err != nil {
			rows.Close()
			return err
		}
		todo = append(todo, r)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return err
	}
	for i, r := range todo {
		if _, err := s.tx.Exec(s.ctx,
			`UPDATE novels SET cover_url = $2 WHERE id = $1 AND (cover_url IS NULL OR cover_url = '' OR (cover_url LIKE 'data:image/svg%' AND cover_url NOT LIKE '%seedall-cover%') OR cover_url LIKE '%/covers/%.svg%')`,
			r.id, typographicCover(r.title, r.author, r.genre, i)); err != nil {
			return err
		}
		s.counts["covers"]++
	}
	if s.counts["covers"] > 0 {
		fmt.Printf("seedall: typographic cover backfilled for %d novels without cover\n", s.counts["covers"])
	}
	return nil
}

// --- coins, unlocks, gifts ----------------------------------------------------

func (s *seedState) seedCoinsAndUnlocks() error {
	readers := s.users["reader"]
	// Seed purchases (sandbox source, marked) fund paid unlocks so the
	// author earned bucket fills exactly like a real paid unlock.
	for i, id := range readers {
		at := s.dayAgo(28-i, 12)
		if _, err := s.led.add(id, 500, "purchase",
			fmt.Sprintf("seed:purchase:reader%d", i+1), "seed", "",
			500, 0, 0, "SANDBOX", `{"seed":true,"note":"seed balance"}`, at); err != nil {
			return err
		}
		// Check-in free coins over the last week.
		for d := 0; d < 5; d++ {
			if _, err := s.led.add(id, 10, "checkin",
				fmt.Sprintf("seed:checkin:reader%d:%d", i+1, d), "seed", "",
				0, 10, 0, "", "", s.dayAgo(d, 7)); err != nil {
				return err
			}
		}
	}
	// Creators also hold a working balance for escrow/jobs.
	for _, role := range []string{"author", "editor", "translator", "voice", "illustrator"} {
		for i, id := range s.users[role] {
			if _, err := s.led.add(id, 2000, "purchase",
				fmt.Sprintf("seed:purchase:%s%d", role, i+1), "seed", "",
				2000, 0, 0, "SANDBOX", `{"seed":true,"note":"seed balance"}`, s.dayAgo(27, 12)); err != nil {
				return err
			}
		}
	}

	// Unlocks: each reader unlocks locked chapters across novels,
	// spread over the last 3 weeks so Statistik Pendapatan has a curve.
	for ri, readerID := range readers {
		for ni, n := range seedNovels {
			if (ri+ni)%2 == 1 {
				continue // each reader follows about half the catalogue
			}
			authorID := s.users["author"][n.authorIdx]
			for c := 4; c <= 7; c++ {
				chapterID := s.chapter[n.slug][c-1]
				at := s.dayAgo(20-(c-4)*4-ri, 20)
				key := fmt.Sprintf("seed:unlock:reader%d:%s:%d", ri+1, n.slug, c)
				inserted, err := s.led.add(readerID, -int64(n.cost), "unlock_spend",
					key, "chapter", chapterID, -int64(n.cost), 0, 0, "",
					fmt.Sprintf(`{"seed":true,"novel_slug":%q}`, n.slug), at)
				if err != nil {
					return err
				}
				if _, err := s.tx.Exec(s.ctx, `
					INSERT INTO chapter_unlocks (user_id, chapter_id, price_paid_coins, created_at)
					VALUES ($1,$2,$3,$4) ON CONFLICT (user_id, chapter_id) DO NOTHING`,
					readerID, chapterID, n.cost, at); err != nil {
					return err
				}
				if !inserted {
					continue
				}
				s.counts["unlocks"]++
				writerAmt, platformAmt := unlockSplit(int64(n.cost))
				if _, err := s.led.add(authorID, writerAmt, "revenue_share",
					key+":writer", "chapter", chapterID, writerAmt, 0, writerAmt, "",
					fmt.Sprintf(`{"seed":true,"gross":%d,"role":"writer","novel_slug":%q}`, n.cost, n.slug), at); err != nil {
					return err
				}
				if _, err := s.led.add(platformID, platformAmt, "platform_fee",
					key+":platform", "chapter", chapterID, platformAmt, 0, 0, "",
					fmt.Sprintf(`{"seed":true,"gross":%d,"role":"platform"}`, n.cost), at); err != nil {
					return err
				}
			}
		}
	}

	// Gifts: two readers gift authors (paid share becomes earned).
	for i := 0; i < 2; i++ {
		n := seedNovels[i*3]
		authorID := s.users["author"][n.authorIdx]
		key := fmt.Sprintf("seed:gift:reader%d:%s", i+1, n.slug)
		at := s.dayAgo(3+i, 21)
		meta := fmt.Sprintf(`{"seed":true,"novel_slug":%q,"message":"Terima kasih babnya!"}`, n.slug)
		inserted, err := s.led.add(readers[i], -20, "gift_send", key+":send",
			"gift", authorID, -20, 0, 0, "", meta, at)
		if err != nil {
			return err
		}
		if inserted {
			if _, err := s.led.add(authorID, 20, "gift_receive", key+":receive",
				"gift", readers[i], 20, 0, 20, "", meta, at); err != nil {
				return err
			}
		}
	}
	return nil
}

// --- activity: reads, likes, comments, follows, library -----------------------

func (s *seedState) seedActivity() error {
	readers := s.users["reader"]
	// Everyone reads: readers read most novels, creators read peers.
	type readerRef struct {
		id   string
		seed int
	}
	var all []readerRef
	for i, id := range readers {
		all = append(all, readerRef{id, i})
	}
	for _, role := range []string{"editor", "translator", "voice", "illustrator", "partner"} {
		for i, id := range s.users[role] {
			all = append(all, readerRef{id, 10 + i})
		}
	}
	for ni, n := range seedNovels {
		authorID := s.users["author"][n.authorIdx]
		for _, r := range all {
			if (r.seed+ni)%3 == 2 {
				continue
			}
			// novel_reads drives reads_count (distinct readers).
			if _, err := s.tx.Exec(s.ctx, `
				INSERT INTO novel_reads (user_id, novel_id, created_at)
				VALUES ($1,$2,$3::timestamptz) ON CONFLICT DO NOTHING`,
				r.id, s.novels[ni], s.dayAgo(25-(r.seed%20), 20)); err != nil {
				return err
			}
			// Reading sessions spread over the last month, chapters
			// progressing, so Statistik Pembaca has a real curve.
			maxChapter := 3 + (r.seed+ni)%6
			for c := 1; c <= maxChapter; c++ {
				at := s.dayAgo(28-c*3-(r.seed%5), 19+(r.seed%3))
				if at.After(s.now) {
					at = s.dayAgo(0, 19)
				}
				var exists bool
				if err := s.tx.QueryRow(s.ctx, `
					SELECT EXISTS (SELECT 1 FROM reading_sessions
					 WHERE user_id = $1 AND chapter_id = $2 AND started_at = $3::timestamptz)`,
					r.id, s.chapter[n.slug][c-1], at).Scan(&exists); err != nil {
					return err
				}
				if exists {
					continue
				}
				if _, err := s.tx.Exec(s.ctx, `
					INSERT INTO reading_sessions (user_id, chapter_id, started_at,
						last_heartbeat_at, heartbeat_count, max_scroll_percent, created_at)
					VALUES ($1,$2,$3::timestamptz,$3::timestamptz + interval '12 minutes',24,100,$3::timestamptz)`,
					r.id, s.chapter[n.slug][c-1], at); err != nil {
					return err
				}
			}
			if _, err := s.tx.Exec(s.ctx, `
				INSERT INTO reading_progress (user_id, chapter_id, percent, updated_at)
				VALUES ($1,$2,100,$3)
				ON CONFLICT (user_id, chapter_id) DO UPDATE SET percent = 100`,
				r.id, s.chapter[n.slug][maxChapter-1], s.dayAgo(1, 20)); err != nil {
				return err
			}
			// Likes from most readers.
			if (r.seed+ni)%4 != 3 {
				if _, err := s.tx.Exec(s.ctx, `
					INSERT INTO novel_likes (user_id, novel_id, created_at)
					VALUES ($1,$2,$3) ON CONFLICT DO NOTHING`,
					r.id, s.novels[ni], s.dayAgo(15-(r.seed%10), 21)); err != nil {
					return err
				}
			}
			_ = authorID
		}
		// reads_count derived from novel_reads, never planted.
		if _, err := s.tx.Exec(s.ctx, `
			UPDATE novels SET reads_count =
				(SELECT COUNT(*) FROM novel_reads WHERE novel_id = $1)
			 WHERE id = $1`, s.novels[ni]); err != nil {
			return err
		}
	}

	// Comments + author replies on early chapters.
	for ni, n := range seedNovels {
		authorID := s.users["author"][n.authorIdx]
		for ci := 0; ci < 4; ci++ {
			readerID := readers[(ni+ci)%len(readers)]
			body := commentBodies[(ni*2+ci)%len(commentBodies)]
			chapterID := s.chapter[n.slug][ci%3]
			var commentID string
			err := s.tx.QueryRow(s.ctx, `
				SELECT id FROM comments WHERE chapter_id = $1 AND user_id = $2 AND body = $3`,
				chapterID, readerID, body).Scan(&commentID)
			if errors.Is(err, pgx.ErrNoRows) {
				if err := s.tx.QueryRow(s.ctx, `
					INSERT INTO comments (chapter_id, user_id, body, created_at, updated_at)
					VALUES ($1,$2,$3,$4,$4) RETURNING id`,
					chapterID, readerID, body, s.dayAgo(10-ci, 20)).Scan(&commentID); err != nil {
					return err
				}
			} else if err != nil {
				return err
			}
			if ci == 0 {
				reply := "Terima kasih sudah membaca! Bab berikutnya sedang ditulis."
				var exists bool
				if err := s.tx.QueryRow(s.ctx, `
					SELECT EXISTS (SELECT 1 FROM comments
					 WHERE parent_id = $1 AND user_id = $2)`, commentID, authorID).Scan(&exists); err != nil {
					return err
				}
				if !exists {
					if _, err := s.tx.Exec(s.ctx, `
						INSERT INTO comments (chapter_id, user_id, parent_id, body, created_at, updated_at)
						VALUES ($1,$2,$3,$4,$5,$5)`,
						chapterID, authorID, commentID, reply, s.dayAgo(9, 9)); err != nil {
						return err
					}
				}
			}
		}
	}

	// Follows + library.
	for i, readerID := range readers {
		for j, authorID := range s.users["author"] {
			if (i+j)%2 == 0 {
				if _, err := s.tx.Exec(s.ctx, `
					INSERT INTO user_follows (follower_id, followed_id, created_at)
					VALUES ($1,$2,$3) ON CONFLICT DO NOTHING`,
					readerID, authorID, s.dayAgo(20-j, 10)); err != nil {
					return err
				}
			}
		}
		for ni := range seedNovels {
			if (i+ni)%2 == 0 {
				if _, err := s.tx.Exec(s.ctx, `
					INSERT INTO library_entries (user_id, novel_id, created_at)
					VALUES ($1,$2,$3) ON CONFLICT DO NOTHING`,
					readerID, s.novels[ni], s.dayAgo(18-ni, 11)); err != nil {
					return err
				}
			}
		}
	}
	return nil
}
