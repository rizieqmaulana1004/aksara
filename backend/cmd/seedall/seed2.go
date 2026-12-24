package main

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// --- jobs & contracts ----------------------------------------------------------

// jobID returns an existing seed job matching the natural key, or
// inserts via the provided statement (which must RETURNING id).
func (s *seedState) jobID(existsQuery string, existsArgs []any, insertQuery string, insertArgs []any) (string, bool, error) {
	var id string
	err := s.tx.QueryRow(s.ctx, existsQuery, existsArgs...).Scan(&id)
	if err == nil {
		return id, false, nil
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		return "", false, err
	}
	if err := s.tx.QueryRow(s.ctx, insertQuery, insertArgs...).Scan(&id); err != nil {
		return "", false, err
	}
	s.counts["jobs"]++
	return id, true, nil
}

func (s *seedState) seedJobsAndContracts() error {
	authors := s.users["author"]
	// Marketplace: translation (direct / revenue share / bidding) + editor.
	type mjob struct {
		novelIdx int
		typ      string
		scheme   string
		descKey  string
		price    any
		percent  any
		retainer int
		target   any
	}
	mjobs := []mjob{
		{0, "translation", "direct", "translation_direct", 120, nil, 0, "en"},
		{2, "translation", "revenue_share", "translation_share", nil, 25, 0, "en"},
		{4, "translation", "bidding", "translation_bidding", nil, nil, 0, "en"},
		{6, "translation", "direct", "translation_direct", 100, nil, 0, "en"},
		{1, "editor", "revenue_share", "editor", nil, 15, 100, nil},
		{3, "editor", "revenue_share", "editor", nil, 20, 0, nil},
		{8, "editor", "revenue_share", "editor", nil, 10, 150, nil},
	}
	var mjobIDs []string
	for i, j := range mjobs {
		n := seedNovels[j.novelIdx]
		writerID := authors[n.authorIdx]
		desc := jobDescriptions[j.descKey]
		id, _, err := s.jobID(
			`SELECT id FROM marketplace_jobs WHERE writer_id=$1 AND novel_id=$2 AND type=$3 AND scheme=$4 AND description=$5`,
			[]any{writerID, s.novels[j.novelIdx], j.typ, j.scheme, desc},
			`INSERT INTO marketplace_jobs (writer_id, novel_id, type, scheme, source_language,
				target_language, price_per_1000_words, revenue_share_percent,
				retainer_coins_per_month, chapters_count, description, status,
				deadline_days, created_at, updated_at)
			 VALUES ($1,$2,$3,$4,'id',$5,$6,$7,$8,20,$9,'open',30,$10,$10) RETURNING id`,
			[]any{writerID, s.novels[j.novelIdx], j.typ, j.scheme, j.target, j.price,
				j.percent, j.retainer, desc, s.dayAgo(6-i%4, 10)})
		if err != nil {
			return fmt.Errorf("marketplace job %d: %w", i, err)
		}
		mjobIDs = append(mjobIDs, id)
		// Bids from matching role users.
		bidders := s.users["translator"]
		if j.typ == "editor" {
			bidders = s.users["editor"]
		}
		for b := 0; b < 3; b++ {
			bidder := bidders[(i+b)%len(bidders)]
			var price, percent, retainer any
			switch j.scheme {
			case "bidding":
				price = 90 + b*15
			case "revenue_share":
				percent = 10 + b*5
				if j.typ == "editor" {
					retainer = 100
				}
			}
			if _, err := s.tx.Exec(s.ctx, `
				INSERT INTO job_bids (job_id, bidder_id, price_per_1000_words,
					revenue_share_percent, retainer_coins_per_month, message, status, created_at, updated_at)
				SELECT $1,$2,$3,$4,$5,$6,'pending',$7,$7
				 WHERE NOT EXISTS (SELECT 1 FROM job_bids WHERE job_id=$1 AND bidder_id=$2)`,
				id, bidder, price, percent, retainer,
				"Halo, saya tertarik dengan lowongan ini. Portofolio dan contoh kerja siap saya kirim.",
				s.dayAgo(4-b, 13)); err != nil {
				return err
			}
		}
	}

	// Cover jobs (illustrator) + bids.
	var coverJobIDs []string
	for i := 0; i < 5; i++ {
		ni := i * 2
		n := seedNovels[ni]
		writerID := authors[n.authorIdx]
		id, _, err := s.jobID(
			`SELECT id FROM cover_jobs WHERE writer_id=$1 AND novel_id=$2 AND brief=$3`,
			[]any{writerID, s.novels[ni], jobDescriptions["cover"]},
			`INSERT INTO cover_jobs (writer_id, novel_id, brief, style_notes, budget_coins,
				status, deadline_days, created_at, updated_at)
			 VALUES ($1,$2,$3,'Ice blue, tipografi bersih, tanpa gradasi',$4,'open',14,$5,$5) RETURNING id`,
			[]any{writerID, s.novels[ni], jobDescriptions["cover"], 800 + i*100, s.dayAgo(5-i%3, 10)})
		if err != nil {
			return err
		}
		coverJobIDs = append(coverJobIDs, id)
		for b := 0; b < 2; b++ {
			bidder := s.users["illustrator"][(i+b)%5]
			if _, err := s.tx.Exec(s.ctx, `
				INSERT INTO cover_bids (job_id, bidder_id, price_coins, message, status, created_at, updated_at)
				SELECT $1,$2,$3,$4,'pending',$5,$5
				 WHERE NOT EXISTS (SELECT 1 FROM cover_bids WHERE job_id=$1 AND bidder_id=$2)`,
				id, bidder, 750+b*100,
				"Saya bisa kerjakan dengan gaya yang diminta, sketsa awal dalam tiga hari.",
				s.dayAgo(3-b, 14)); err != nil {
				return err
			}
		}
	}

	// Audiobook jobs (voice over) + applications.
	for i := 0; i < 4; i++ {
		ni := i*2 + 1
		n := seedNovels[ni]
		writerID := authors[n.authorIdx]
		scheme, descKey := "direct", "audiobook_direct"
		var price, percent any = 1500, nil
		if i%2 == 1 {
			scheme, descKey, price, percent = "revenue_share", "audiobook_share", nil, 20
		}
		id, _, err := s.jobID(
			`SELECT id FROM audiobook_jobs WHERE writer_id=$1 AND novel_id=$2 AND scheme=$3 AND description=$4`,
			[]any{writerID, s.novels[ni], scheme, jobDescriptions[descKey]},
			`INSERT INTO audiobook_jobs (writer_id, novel_id, scheme, price_coins,
				revenue_share_percent, chapters_count, language, description, status,
				deadline_days, created_at, updated_at)
			 VALUES ($1,$2,$3,$4,$5,12,'id',$6,'open',30,$7,$7) RETURNING id`,
			[]any{writerID, s.novels[ni], scheme, price, percent,
				jobDescriptions[descKey], s.dayAgo(4-i%3, 10)})
		if err != nil {
			return err
		}
		for b := 0; b < 2; b++ {
			applicant := s.users["voice"][(i+b)%5]
			var pPrice, pPercent any
			if scheme == "direct" {
				pPrice = 1400 + b*100
			} else {
				pPercent = 15 + b*5
			}
			if _, err := s.tx.Exec(s.ctx, `
				INSERT INTO audiobook_applications (job_id, applicant_id, message, status,
					proposed_price_coins, proposed_revenue_percent, created_at, updated_at)
				SELECT $1,$2,$3,'pending',$4,$5,$6,$6
				 WHERE NOT EXISTS (SELECT 1 FROM audiobook_applications WHERE job_id=$1 AND applicant_id=$2)`,
				id, applicant,
				"Suara saya cocok untuk genre ini, contoh narasi siap dikirim.",
				pPrice, pPercent, s.dayAgo(2-b, 15)); err != nil {
				return err
			}
		}
	}

	// Contracts: one active editor revenue-share, one active translator
	// revenue-share (future unlocks split to them via split.go), and one
	// completed direct translation contract with escrow held then
	// released through the ledger (writer debit, worker earned credit,
	// platform fee) so escrow numbers reconcile.
	if _, err := s.seedContract(mjobIDs[4], "editor", "revenue_share",
		authors[seedNovels[1].authorIdx], s.users["editor"][0], s.novels[1],
		nil, 15, 100, "active", 0); err != nil {
		return err
	}
	if _, err := s.seedContract(mjobIDs[1], "translation", "revenue_share",
		authors[seedNovels[2].authorIdx], s.users["translator"][0], s.novels[2],
		nil, 25, 0, "active", 0); err != nil {
		return err
	}
	// Completed escrow contract: 1000 coins held, released 700/300.
	writerID := authors[seedNovels[0].authorIdx]
	workerID := s.users["translator"][1]
	contractID, err := s.seedContract(mjobIDs[0], "translation", "direct",
		writerID, workerID, s.novels[0], 120, nil, 0, "completed", 1000)
	if err != nil {
		return err
	}
	at := s.dayAgo(12, 10)
	if _, err := s.led.add(writerID, -1000, "escrow_hold",
		"seed:escrow:hold:"+contractID, "contract", contractID,
		-1000, 0, 0, "", `{"seed":true}`, at); err != nil {
		return err
	}
	if _, err := s.led.add(workerID, 700, "escrow_release",
		"seed:escrow:release:"+contractID, "contract", contractID,
		700, 0, 700, "", `{"seed":true}`, s.dayAgo(5, 10)); err != nil {
		return err
	}
	if _, err := s.led.add(platformID, 300, "platform_fee",
		"seed:escrow:fee:"+contractID, "contract", contractID,
		300, 0, 0, "", `{"seed":true}`, s.dayAgo(5, 10)); err != nil {
		return err
	}
	_ = coverJobIDs
	return nil
}

func (s *seedState) seedContract(jobID, typ, scheme, writerID, workerID, novelID string,
	price, percent any, retainer int, status string, escrow int64) (string, error) {
	var id string
	err := s.tx.QueryRow(s.ctx, `
		SELECT id FROM contracts WHERE writer_id=$1 AND worker_id=$2 AND novel_id=$3 AND type=$4`,
		writerID, workerID, novelID, typ).Scan(&id)
	if err == nil {
		return id, nil
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		return "", err
	}
	target := any(nil)
	if typ == "translation" {
		target = "en"
	}
	released := int64(0)
	if status == "completed" {
		released = escrow
	}
	if err := s.tx.QueryRow(s.ctx, `
		INSERT INTO contracts (job_id, type, scheme, writer_id, worker_id, novel_id,
			source_language, target_language, price_per_1000_words, revenue_share_percent,
			retainer_coins_per_month, chapters_count, escrow_total, escrow_released,
			status, platform_fee_percent, deadline_at, started_at, created_at, updated_at)
		VALUES ($1,$2,$3,$4,$5,$6,'id',$7,$8,$9,$10,20,$11,$12,$13,30,$14,$15,$15,$15)
		RETURNING id`,
		jobID, typ, scheme, writerID, workerID, novelID, target, price, percent,
		retainer, escrow, released, status, s.now.AddDate(0, 1, 0), s.dayAgo(14, 10)).Scan(&id); err != nil {
		return "", err
	}
	// The job that produced a contract is filled.
	if _, err := s.tx.Exec(s.ctx,
		`UPDATE marketplace_jobs SET status='filled', updated_at=now() WHERE id=$1`, jobID); err != nil {
		return "", err
	}
	return id, nil
}

// --- community -----------------------------------------------------------------

func (s *seedState) seedCommunity() error {
	authors := s.users["author"]
	readers := s.users["reader"]
	for i, body := range postBodies {
		authorID := authors[i%len(authors)]
		if i%4 == 3 {
			authorID = readers[i%len(readers)]
		}
		var novelID any
		if i%2 == 0 {
			novelID = s.novels[i%len(s.novels)]
		}
		var postID string
		err := s.tx.QueryRow(s.ctx,
			`SELECT id FROM posts WHERE author_id=$1 AND body=$2`, authorID, body).Scan(&postID)
		if errors.Is(err, pgx.ErrNoRows) {
			if err := s.tx.QueryRow(s.ctx, `
				INSERT INTO posts (author_id, body, novel_id, status, created_at, updated_at)
				VALUES ($1,$2,$3,'open',$4,$4) RETURNING id`,
				authorID, body, novelID, s.dayAgo(12-i, 18)).Scan(&postID); err != nil {
				return err
			}
			s.counts["posts"]++
		} else if err != nil {
			return err
		}
		for j := 0; j < 4; j++ {
			liker := readers[(i+j)%len(readers)]
			if liker == authorID {
				continue
			}
			if _, err := s.tx.Exec(s.ctx, `
				INSERT INTO post_likes (post_id, user_id, created_at)
				VALUES ($1,$2,$3) ON CONFLICT DO NOTHING`,
				postID, liker, s.dayAgo(11-i, 19)); err != nil {
				return err
			}
		}
		commenter := readers[(i+1)%len(readers)]
		if commenter != authorID {
			var exists bool
			if err := s.tx.QueryRow(s.ctx, `
				SELECT EXISTS (SELECT 1 FROM post_comments WHERE post_id=$1 AND author_id=$2)`,
				postID, commenter).Scan(&exists); err != nil {
				return err
			}
			if !exists {
				if _, err := s.tx.Exec(s.ctx, `
					INSERT INTO post_comments (post_id, author_id, body, status, created_at)
					VALUES ($1,$2,$3,'open',$4)`,
					postID, commenter, "Setuju banget, terima kasih sudah berbagi!",
					s.dayAgo(11-i, 20)); err != nil {
					return err
				}
			}
		}
	}
	return nil
}

// --- events, lists, chat, notifications ----------------------------------------

func (s *seedState) seedEventsListsChat() error {
	type event struct {
		titleID, titleEN, descID, descEN, typ string
		target, reward                        int
		starts, ends                          time.Time
	}
	events := []event{
		{"[Seed] Tantangan Baca 7 Bab", "[Seed] Read 7 Chapters Challenge",
			"Baca 7 bab minggu ini dan dapatkan koin bonus.", "Read 7 chapters this week and earn bonus coins.",
			"read_chapters", 7, 50, s.dayAgo(2, 0), s.now.AddDate(0, 0, 12)},
		{"[Seed] Absen 5 Hari Beruntun", "[Seed] 5-Day Check-in Streak",
			"Check-in lima hari beruntun untuk koin tambahan.", "Check in five days in a row for extra coins.",
			"checkin_days", 5, 30, s.dayAgo(1, 0), s.now.AddDate(0, 0, 20)},
		{"[Seed] Festival Romansa", "[Seed] Romance Festival",
			"Baca novel romansa pilihan editor selama festival.", "Read editor-picked romance novels during the festival.",
			"read_chapters", 10, 100, s.now.AddDate(0, 0, 5), s.now.AddDate(0, 0, 19)},
		{"[Seed] Undang Teman Membaca", "[Seed] Invite Friends to Read",
			"Undang teman bergabung dan membaca bersamamu.", "Invite friends to join and read with you.",
			"invite_friends", 3, 60, s.now.AddDate(0, 0, 9), s.now.AddDate(0, 0, 30)},
	}
	var eventIDs []string
	for _, e := range events {
		var id string
		err := s.tx.QueryRow(s.ctx,
			`SELECT id FROM coin_events WHERE title_id=$1`, e.titleID).Scan(&id)
		if errors.Is(err, pgx.ErrNoRows) {
			if err := s.tx.QueryRow(s.ctx, `
				INSERT INTO coin_events (title_id, title_en, description_id, description_en,
					event_type, target, reward_coins, starts_at, ends_at, is_active, category)
				VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,true,'koin') RETURNING id`,
				e.titleID, e.titleEN, e.descID, e.descEN, e.typ, e.target, e.reward,
				e.starts, e.ends).Scan(&id); err != nil {
				return err
			}
			s.counts["events"]++
		} else if err != nil {
			return err
		}
		eventIDs = append(eventIDs, id)
	}
	// Participants on the running events.
	for _, id := range eventIDs[:2] {
		for _, readerID := range s.users["reader"] {
			if _, err := s.tx.Exec(s.ctx, `
				INSERT INTO coin_event_participants (event_id, user_id, joined_at)
				VALUES ($1,$2,$3) ON CONFLICT DO NOTHING`,
				id, readerID, s.dayAgo(1, 9)); err != nil {
				return err
			}
		}
	}

	// Reading lists (public) per reader.
	listTitles := []string{"Favorit Bulan Ini", "Bacaan Akhir Pekan", "Romansa Pilihan", "Misteri Terbaik", "Sedang Diikuti"}
	for i, readerID := range s.users["reader"] {
		var listID string
		err := s.tx.QueryRow(s.ctx,
			`SELECT id FROM reading_lists WHERE owner_id=$1 AND title=$2`,
			readerID, listTitles[i]).Scan(&listID)
		if errors.Is(err, pgx.ErrNoRows) {
			if err := s.tx.QueryRow(s.ctx, `
				INSERT INTO reading_lists (owner_id, title, description, is_public, created_at, updated_at)
				VALUES ($1,$2,'Koleksi bacaan pilihan dari Novelovia.',true,$3,$3) RETURNING id`,
				readerID, listTitles[i], s.dayAgo(15-i, 12)).Scan(&listID); err != nil {
				return err
			}
		} else if err != nil {
			return err
		}
		for j := 0; j < 4; j++ {
			if _, err := s.tx.Exec(s.ctx, `
				INSERT INTO reading_list_items (list_id, novel_id, note, created_at)
				VALUES ($1,$2,'',$3) ON CONFLICT DO NOTHING`,
				listID, s.novels[(i*2+j)%len(s.novels)], s.dayAgo(14-j, 12)); err != nil {
				return err
			}
		}
	}

	// Chats: reader<->author and creator<->creator (allowed pairs).
	type chat struct {
		a, b string
		msgs [][2]string // sender index 0=a 1=b, body
	}
	chats := []chat{
		{s.users["reader"][0], s.users["author"][0], [][2]string{
			{"0", "Halo kak, aku baru selesai baca bab terakhir. Suratnya dari siapa sebenarnya?"},
			{"1", "Halo! Terima kasih sudah membaca. Jawabannya ada di bab berikutnya, ditunggu ya."},
			{"0", "Siap, aku tunggu Jumat malam!"},
		}},
		{s.users["author"][1], s.users["editor"][0], [][2]string{
			{"0", "Halo, outline bab 13-20 sudah aku kirim. Mohon dilihat bagian konflik tengahnya."},
			{"1", "Siap, aku baca malam ini. Sekilas strukturnya sudah jauh lebih rapi."},
		}},
		{s.users["author"][2], s.users["translator"][0], [][2]string{
			{"0", "Terjemahan bab pertama bagus sekali, terima kasih!"},
			{"1", "Sama-sama. Glosarium istilah sudah aku rapikan untuk bab berikutnya."},
		}},
		{s.users["reader"][1], s.users["author"][2], [][2]string{
			{"0", "Kak, rumah di Gang Kenanga itu terinspirasi tempat asli?"},
			{"1", "Sebagian iya, gangnya ada, rumahnya karanganku sendiri."},
		}},
	}
	for _, c := range chats {
		a, b := c.a, c.b
		if a > b {
			a, b = b, a
		}
		var convID string
		err := s.tx.QueryRow(s.ctx, `
			SELECT id FROM chat_conversations
			 WHERE kind='direct' AND participant_a=$1 AND participant_b=$2`, a, b).Scan(&convID)
		if errors.Is(err, pgx.ErrNoRows) {
			if err := s.tx.QueryRow(s.ctx, `
				INSERT INTO chat_conversations (kind, participant_a, participant_b, status, last_message_at, created_at)
				VALUES ('direct',$1,$2,'open',$3,$3) RETURNING id`,
				a, b, s.dayAgo(2, 20)).Scan(&convID); err != nil {
				return err
			}
		} else if err != nil {
			return err
		}
		for mi, m := range c.msgs {
			sender := c.a
			if m[0] == "1" {
				sender = c.b
			}
			var exists bool
			if err := s.tx.QueryRow(s.ctx, `
				SELECT EXISTS (SELECT 1 FROM chat_messages
				 WHERE conversation_id=$1 AND sender_id=$2 AND body=$3)`,
				convID, sender, m[1]).Scan(&exists); err != nil {
				return err
			}
			if exists {
				continue
			}
			if _, err := s.tx.Exec(s.ctx, `
				INSERT INTO chat_messages (conversation_id, sender_id, body, created_at)
				VALUES ($1,$2,$3,$4)`,
				convID, sender, m[1], s.dayAgo(2, 20).Add(time.Duration(mi)*7*time.Minute)); err != nil {
				return err
			}
		}
	}

	// Notifications: chapter_new for readers, gift/comment for authors.
	for i, readerID := range s.users["reader"] {
		n := seedNovels[i*2]
		if err := s.notify(readerID, s.users["author"][n.authorIdx], "chapter_new", "chapters",
			"/novel/"+s.novels[i*2]+"/chapter/12",
			fmt.Sprintf(`{"seed_key":"seed:notif:chapter:%d","novel_title":%q,"novel_id":%q,"novel_slug":%q,"chapter_number":12}`, i, n.title, s.novels[i*2], n.slug),
			s.dayAgo(1, 19)); err != nil {
			return err
		}
	}
	for i, authorID := range s.users["author"] {
		// Deep-link to the chapter like the real comment_reply
		// notification. The old /chat?tab=fanshub href pointed at
		// the Fanshub tab Rizieq removed from Pesan (2026-12-20).
		n := seedNovels[i*2]
		if err := s.notify(authorID, s.users["reader"][i], "comment_reply", "comments",
			"/novel/"+s.novels[i*2]+"/chapter/12",
			fmt.Sprintf(`{"seed_key":"seed:notif:comment:%d","novel_title":%q,"novel_id":%q,"novel_slug":%q,"chapter_number":12}`, i, n.title, s.novels[i*2], n.slug),
			s.dayAgo(1, 21)); err != nil {
			return err
		}
	}
	return nil
}

func (s *seedState) notify(userID, actorID, kind, category, href, payload string, at time.Time) error {
	var exists bool
	if err := s.tx.QueryRow(s.ctx, `
		SELECT EXISTS (SELECT 1 FROM notifications
		 WHERE user_id=$1 AND payload->>'seed_key' = $2::jsonb->>'seed_key')`,
		userID, payload).Scan(&exists); err != nil {
		return err
	}
	if exists {
		// Refresh the seed row in place: an older seed run may
		// have stored a stale href/category (fanshub tab) that
		// idempotency would otherwise keep forever.
		_, err := s.tx.Exec(s.ctx, `
			UPDATE notifications
			   SET kind = $2, category = $3, href = $4,
			       payload = $5::jsonb
			 WHERE user_id = $1
			   AND payload->>'seed_key' = $5::jsonb->>'seed_key'`,
			userID, kind, category, href, payload)
		return err
	}
	_, err := s.tx.Exec(s.ctx, `
		INSERT INTO notifications (user_id, actor_id, kind, category, href, payload, created_at)
		VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7)`,
		userID, actorID, kind, category, href, payload, at)
	return err
}

// --- hero ----------------------------------------------------------------------

func (s *seedState) seedHero() error {
	// Only a slide that can actually render counts as curated:
	// active, inside its schedule window, novel slides pointing at
	// a public novel, banner slides carrying a real image, and a
	// non-blank title. A table full of broken rows must not block
	// the seed hero (it rendered as an empty black frame).
	var active int
	if err := s.tx.QueryRow(s.ctx, `
		SELECT COUNT(*) FROM hero_slides hs
		LEFT JOIN novels n ON n.slug = hs.novel_slug
		WHERE hs.is_active
		  AND (hs.starts_at IS NULL OR hs.starts_at <= now())
		  AND (hs.ends_at IS NULL OR hs.ends_at > now())
		  AND btrim(hs.title_id) <> ''
		  AND (hs.kind <> 'novel' OR (n.id IS NOT NULL AND n.is_public
		       AND n.deleted_at IS NULL AND n.takedown_at IS NULL))
		  AND (hs.kind <> 'banner' OR (hs.image_url IS NOT NULL
		       AND btrim(hs.image_url) <> ''
		       AND (hs.image_url NOT LIKE 'data:image/svg%' OR hs.image_url LIKE '%seedall-cover%')))`).Scan(&active); err != nil {
		return err
	}
	if active > 0 {
		return nil // admin already curated the hero; never override
	}
	slides := []struct {
		kind, kicker, title, body, cta, href, slug string
	}{
		{"novel", "Pilihan Editor", seedNovels[0].title, seedNovels[0].synopsis, "Baca", "/novel/" + s.novels[0], seedNovels[0].slug},
		{"novel", "Pilihan Editor", seedNovels[2].title, seedNovels[2].synopsis, "Baca", "/novel/" + s.novels[2], seedNovels[2].slug},
		{"marketplace", "Pekerjaan", "Temukan Editor dan Penerjemah", "Lowongan editor, penerjemah, ilustrator, dan pengisi suara sedang terbuka.", "Lihat Pekerjaan", "/marketplace", ""},
	}
	for i, sl := range slides {
		title := "[Seed] " + sl.title
		var exists bool
		if err := s.tx.QueryRow(s.ctx,
			`SELECT EXISTS (SELECT 1 FROM hero_slides WHERE title_id=$1)`, title).Scan(&exists); err != nil {
			return err
		}
		if exists {
			// A previous seed row that was deactivated or left
			// pointing at a stale slug: repair only our own
			// [Seed] row, never an admin slide.
			var slugArg any
			if sl.slug != "" {
				slugArg = sl.slug
			}
			if _, err := s.tx.Exec(s.ctx, `
				UPDATE hero_slides
				   SET kind=$2, novel_slug=$3, cta_href=$4,
				       sort_order=$5, is_active=true,
				       starts_at=NULL, ends_at=NULL
				 WHERE title_id=$1 AND title_id LIKE '[Seed] %'`,
				title, sl.kind, slugArg, sl.href, i); err != nil {
				return err
			}
			continue
		}
		var slugArg any
		if sl.slug != "" {
			slugArg = sl.slug
		}
		if _, err := s.tx.Exec(s.ctx, `
			INSERT INTO hero_slides (kind, kicker_id, kicker_en, title_id, title_en,
				body_id, body_en, cta_label_id, cta_label_en, cta_href, novel_slug,
				sort_order, is_active)
			VALUES ($1,$2,$2,$3,$3,$4,$4,$5,$5,$6,$7,$8,true)`,
			sl.kind, sl.kicker, title, sl.body, sl.cta, sl.href, slugArg, i); err != nil {
			return err
		}
	}
	return nil
}

// --- clean ---------------------------------------------------------------------

func cleanSeed(ctx context.Context, pool *pgxpool.Pool) error {
	tx, err := pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)

	userScope := `SELECT id FROM users WHERE email LIKE '%` + seedDomain + `'`
	novelScope := `SELECT id FROM novels WHERE slug LIKE 'seed-%'`
	stmts := []string{
		// Backfilled covers on non-seed novels revert to no cover.
		`UPDATE novels SET cover_url = NULL
		  WHERE slug NOT LIKE 'seed-%' AND cover_url LIKE '%` + coverMarker + `%'`,
		`DELETE FROM hero_slides WHERE title_id LIKE '[Seed] %'`,
		`DELETE FROM coin_event_participants WHERE event_id IN (SELECT id FROM coin_events WHERE title_id LIKE '[Seed] %')`,
		`DELETE FROM coin_event_claims WHERE event_id IN (SELECT id FROM coin_events WHERE title_id LIKE '[Seed] %')`,
		`DELETE FROM coin_events WHERE title_id LIKE '[Seed] %'`,
		`DELETE FROM notifications WHERE user_id IN (` + userScope + `) OR actor_id IN (` + userScope + `)`,
		`DELETE FROM chat_messages WHERE conversation_id IN (SELECT id FROM chat_conversations WHERE participant_a IN (` + userScope + `) OR participant_b IN (` + userScope + `))`,
		`DELETE FROM chat_conversations WHERE participant_a IN (` + userScope + `) OR participant_b IN (` + userScope + `)`,
		`DELETE FROM post_comments WHERE author_id IN (` + userScope + `) OR post_id IN (SELECT id FROM posts WHERE author_id IN (` + userScope + `))`,
		`DELETE FROM post_likes WHERE user_id IN (` + userScope + `) OR post_id IN (SELECT id FROM posts WHERE author_id IN (` + userScope + `))`,
		`DELETE FROM posts WHERE author_id IN (` + userScope + `)`,
		`DELETE FROM reading_list_items WHERE list_id IN (SELECT id FROM reading_lists WHERE owner_id IN (` + userScope + `)) OR novel_id IN (` + novelScope + `)`,
		`DELETE FROM reading_lists WHERE owner_id IN (` + userScope + `)`,
		`DELETE FROM contract_ratings WHERE contract_id IN (SELECT id FROM contracts WHERE novel_id IN (` + novelScope + `) OR writer_id IN (` + userScope + `) OR worker_id IN (` + userScope + `))`,
		`DELETE FROM retainer_charges WHERE contract_id IN (SELECT id FROM contracts WHERE novel_id IN (` + novelScope + `))`,
		`DELETE FROM contract_milestones WHERE contract_id IN (SELECT id FROM contracts WHERE novel_id IN (` + novelScope + `))`,
		`DELETE FROM contracts WHERE novel_id IN (` + novelScope + `) OR writer_id IN (` + userScope + `) OR worker_id IN (` + userScope + `)`,
		`DELETE FROM job_bids WHERE job_id IN (SELECT id FROM marketplace_jobs WHERE novel_id IN (` + novelScope + `)) OR bidder_id IN (` + userScope + `)`,
		`DELETE FROM marketplace_jobs WHERE novel_id IN (` + novelScope + `) OR writer_id IN (` + userScope + `)`,
		`DELETE FROM cover_contracts WHERE job_id IN (SELECT id FROM cover_jobs WHERE novel_id IN (` + novelScope + `))`,
		`DELETE FROM cover_bids WHERE job_id IN (SELECT id FROM cover_jobs WHERE novel_id IN (` + novelScope + `)) OR bidder_id IN (` + userScope + `)`,
		`DELETE FROM cover_jobs WHERE novel_id IN (` + novelScope + `) OR writer_id IN (` + userScope + `)`,
		`DELETE FROM audiobook_projects WHERE job_id IN (SELECT id FROM audiobook_jobs WHERE novel_id IN (` + novelScope + `))`,
		`DELETE FROM audiobook_applications WHERE job_id IN (SELECT id FROM audiobook_jobs WHERE novel_id IN (` + novelScope + `)) OR applicant_id IN (` + userScope + `)`,
		`DELETE FROM audiobook_jobs WHERE novel_id IN (` + novelScope + `) OR writer_id IN (` + userScope + `)`,
		// Platform-fee ledger rows created by the seed.
		`DELETE FROM coin_ledger WHERE idempotency_key LIKE 'seed:%'`,
		`DELETE FROM novels WHERE id IN (` + novelScope + `)`,
		`DELETE FROM users WHERE id IN (` + userScope + `)
		   AND NOT EXISTS (SELECT 1 FROM novels WHERE author_id = users.id)`,
	}
	for _, stmt := range stmts {
		if _, err := tx.Exec(ctx, stmt); err != nil {
			return fmt.Errorf("clean: %w", err)
		}
	}
	// Resync platform balance after removing seed fee rows.
	if _, err := tx.Exec(ctx, `
		UPDATE coin_balances SET
			balance = (SELECT COALESCE(SUM(amount),0) FROM coin_ledger WHERE user_id = $1),
			paid_balance = (SELECT COALESCE(SUM(paid_amount),0) FROM coin_ledger WHERE user_id = $1),
			free_balance = (SELECT COALESCE(SUM(free_amount),0) FROM coin_ledger WHERE user_id = $1),
			earned_balance = (SELECT COALESCE(SUM(earned_amount),0) FROM coin_ledger WHERE user_id = $1),
			updated_at = now()
		 WHERE user_id = $1`, platformID); err != nil {
		return err
	}
	if err := tx.Commit(ctx); err != nil {
		return err
	}
	fmt.Println("seedall -clean: seed users, novels, jobs, posts, events, chats and ledger rows removed; backfilled covers reverted")
	return nil
}
