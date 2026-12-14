package main

// Original generated content banks for the dev seed. Everything here is
// written for Novelovia debugging: no copied text, no lorem ipsum.
// Sentences are template-varied prose so reader/search debugging feels
// like real chapters.

import (
	"fmt"
	"math/rand"
	"regexp"
	"strings"
)

var (
	// "Di Rani tidak pernah…" / "In Maya never…": a person where the
	// place belongs, with no comma. Legit openings either name a
	// place then a comma ("Di Malang, Laras…") or start with the MC.
	brokenOpeningRe = regexp.MustCompile(`^(Di|In) [A-Z][a-z]+ (tidak pernah|tak pernah|never)\b`)
	// ". tiket kereta …" — sentence starting lowercase.
	lowercaseSentenceRe = regexp.MustCompile(`\. [a-z]`)
)

func pick(r *rand.Rand, bank []string) string { return bank[r.Intn(len(bank))] }

var authorNames = []string{
	"Dev Larasati", "Dev Pramudya", "Dev Anggraini", "Dev Saputra",
	"Dev Maheswari", "Dev Nugroho", "Dev Kartika", "Dev Firmansyah",
	"Dev Amelia", "Dev Hartawan", "Dev Salsabila", "Dev Ramadhan",
	"Dev Chen", "Dev Nakamura", "Dev Santos", "Dev Nguyen",
	"Dev Park", "Dev Tan", "Dev Lim", "Dev Garcia",
	"Dev Smith", "Dev Brown", "Dev Wilson", "Dev Taylor",
}

var namesID = []string{
	"Arka", "Nara", "Bima", "Sinta", "Raka", "Dewi", "Galih", "Ayu",
	"Bagas", "Kirana", "Damar", "Laras", "Fajar", "Intan", "Yoga", "Rani",
	"Satria", "Mega", "Ilham", "Tania",
}
var namesEN = []string{
	"Elena", "Marcus", "Clara", "Julian", "Sofia", "Adrian", "Maya",
	"Lucas", "Isabelle", "Noah", "Aria", "Ethan", "Lena", "Victor",
	"Nora", "Felix", "Iris", "Hugo", "Mira", "Owen",
}

func namesFor(lang string) []string {
	if lang == "en" {
		return namesEN
	}
	return namesID
}

var placesID = []string{
	"Yogyakarta", "Bandung", "Surabaya", "Semarang", "Malang", "Bogor",
	"Makassar", "Palembang", "Denpasar", "Solo", "pelabuhan tua itu",
	"kota kecil di kaki gunung", "kampung halaman", "stasiun terakhir",
}
var placesEN = []string{
	"Lisbon", "Edinburgh", "Kyoto", "Hanoi", "Manila", "Kuala Lumpur",
	"Singapore", "Bangkok", "the old harbor town", "a village by the river",
	"the town at the end of the line", "a city that never quite sleeps",
}

func placesFor(lang string) []string {
	if lang == "en" {
		return placesEN
	}
	return placesID
}

func objectsFor(lang, genre string) []string {
	if lang == "en" {
		switch genre {
		case "fantasy":
			return []string{"a silver key", "the ember stone", "an old spellbook", "a broken crown"}
		case "mystery", "thriller", "horror":
			return []string{"a sealed envelope", "the missing ledger", "a brass key", "an unsigned letter"}
		case "science-fiction":
			return []string{"the signal", "a damaged core", "the last archive", "a black box"}
		default:
			// Portable objects only: synopsis templates have the
			// lead carrying/finding the object, so "the family
			// house" read as broken prose.
			return []string{"an old photograph", "a train ticket", "the house key", "a handwritten recipe"}
		}
	}
	switch genre {
	case "fantasy":
		return []string{"kunci perak", "batu bara api", "kitab mantra tua", "mahkota yang retak"}
	case "mystery", "thriller", "horror":
		return []string{"amplop tersegel", "buku kas yang hilang", "kunci kuningan", "surat tanpa nama"}
	case "science-fiction":
		return []string{"sinyal misterius", "inti mesin yang rusak", "arsip terakhir", "kotak hitam"}
	default:
		return []string{"foto lama", "tiket kereta", "kunci rumah tua", "resep tulisan tangan"}
	}
}

// --- titles ----------------------------------------------------------------

var titleNounsID = map[string][]string{
	"romance":         {"Senja", "Hujan", "Janji", "Rindu", "Bunga", "Surat", "Kenangan", "Pelukan"},
	"mystery":         {"Bayangan", "Jejak", "Rahasia", "Kode", "Lorong", "Saksi", "Arsip", "Kunci"},
	"historical":      {"Mahkota", "Kerajaan", "Perang", "Sumpah", "Takhta", "Benteng", "Pusaka", "Dinasti"},
	"contemporary":    {"Kota", "Kopi", "Apartemen", "Kantor", "Jalanan", "Musim", "Tetangga", "Mimpi"},
	"fantasy":         {"Naga", "Pedang", "Menara", "Hutan", "Bintang", "Mantra", "Portal", "Rune"},
	"science-fiction": {"Sinyal", "Orbit", "Koloni", "Mesin", "Bintang", "Arsip", "Kapsul", "Protokol"},
	"thriller":        {"Target", "Jebakan", "Sandi", "Pelarian", "Saksi", "Deadline", "Bayangan", "Racun"},
	"horror":          {"Rumah", "Kuburan", "Bisikan", "Lorong", "Cermin", "Boneka", "Desa", "Malam"},
	"comedy":          {"Bos", "Tetangga", "Kucing", "Warung", "Kantor", "Pacar", "Kost", "Mertua"},
	"drama":           {"Keluarga", "Warisan", "Pilihan", "Luka", "Harapan", "Perpisahan", "Rumah", "Air Mata"},
}
var titleNounsEN = map[string][]string{
	"romance":         {"Sunset", "Promise", "Letters", "Rain", "Garden", "Heart", "Summer", "Vow"},
	"mystery":         {"Shadow", "Cipher", "Archive", "Witness", "Key", "Corridor", "Secret", "Trail"},
	"historical":      {"Crown", "Kingdom", "Throne", "Oath", "Fortress", "Dynasty", "Banner", "Empire"},
	"contemporary":    {"City", "Coffee", "Apartment", "Office", "Season", "Neighbor", "Dream", "Street"},
	"fantasy":         {"Dragon", "Sword", "Tower", "Forest", "Star", "Spell", "Portal", "Rune"},
	"science-fiction": {"Signal", "Orbit", "Colony", "Archive", "Capsule", "Protocol", "Machine", "Void"},
	"thriller":        {"Target", "Trap", "Code", "Escape", "Witness", "Deadline", "Shadow", "Poison"},
	"horror":          {"House", "Whisper", "Mirror", "Village", "Doll", "Corridor", "Night", "Grave"},
	"comedy":          {"Boss", "Neighbor", "Cat", "Office", "Landlord", "Roommate", "Bakery", "Wedding"},
	"drama":           {"Family", "Inheritance", "Choice", "Wound", "Hope", "Farewell", "Home", "Tears"},
}

// Title places are proper names only: the descriptive place phrases
// ("pelabuhan tua itu", "the old harbor town") read as broken titles
// ("Pelukan di pelabuhan tua itu", "The Sunset of the old harbor
// town"). Synopsis/chapter prose keeps the full place banks.
var titlePlacesID = []string{
	"Yogyakarta", "Bandung", "Surabaya", "Semarang", "Malang", "Bogor",
	"Makassar", "Palembang", "Denpasar", "Solo",
}
var titlePlacesEN = []string{
	"Lisbon", "Edinburgh", "Kyoto", "Hanoi", "Manila", "Kuala Lumpur",
	"Singapore", "Bangkok",
}

func makeTitle(r *rand.Rand, genre, lang string) string {
	if lang == "en" {
		n := pick(r, titleNounsEN[genre])
		n2 := pick(r, titleNounsEN[genre])
		for n2 == n { // never "Hope and Hope"
			n2 = pick(r, titleNounsEN[genre])
		}
		name := pick(r, namesEN)
		place := pick(r, titlePlacesEN)
		switch r.Intn(8) {
		case 0:
			return fmt.Sprintf("The %s of %s", n, place)
		case 1:
			return fmt.Sprintf("%s and the %s", name, n)
		case 2:
			return fmt.Sprintf("The Last %s", n)
		case 3:
			return fmt.Sprintf("When the %s Falls", n)
		case 4:
			return fmt.Sprintf("A %s for %s", n, name)
		case 5:
			return fmt.Sprintf("Behind the %s", n)
		case 6:
			return fmt.Sprintf("%s of %s", n, n2)
		default:
			return fmt.Sprintf("The %s Keeper", n)
		}
	}
	n := pick(r, titleNounsID[genre])
	n2 := pick(r, titleNounsID[genre])
	for n2 == n { // never "Perpisahan dan Perpisahan"
		n2 = pick(r, titleNounsID[genre])
	}
	name := pick(r, namesID)
	place := pick(r, titlePlacesID)
	switch r.Intn(8) {
	case 0:
		return fmt.Sprintf("%s di %s", n, place)
	case 1:
		return fmt.Sprintf("%s dan %s", name, n)
	case 2:
		return fmt.Sprintf("%s Terakhir", n)
	case 3:
		return fmt.Sprintf("Ketika %s Jatuh", n)
	case 4:
		return fmt.Sprintf("%s untuk %s", n, name)
	case 5:
		return fmt.Sprintf("Di Balik %s", n)
	case 6:
		return fmt.Sprintf("%s dan %s", n, n2)
	default:
		return fmt.Sprintf("Penjaga %s", n)
	}
}

// --- synopsis --------------------------------------------------------------

// makeSynopsis composes a blurb from an opening, a genre hook and a
// closing (8 x ~3 x 6 combinations per language, before names/place/
// object vary). The old generator had exactly 3 whole templates per
// language, so a 60-novel catalogue repeated the same three blurbs
// with names swapped — near-duplicate synopses across the grid
// (re-audit 2026-12-14). Placeholders ({mc} etc., substituted like
// chapter prose) replace fmt %s verbs: a verb/arg mismatch used to
// leak "%!(EXTRA string=...)" into stored synopses, and placeholders
// make that failure class impossible. generate() additionally
// retries on an exact duplicate, so no two dev novels share a blurb.
// Templates deliberately avoid the old templates' signature phrases
// so migration 000026 can recognise (and rewrite) pre-fix rows
// without ever touching a fresh seed.
func makeSynopsis(r *rand.Rand, lang, genre, mc, other, place, object string) string {
	var openings, closings []string
	var hooks map[string][]string
	if lang == "en" {
		openings = []string{
			"When {mc} returns to {place}, word of {object} starts circulating again, and an old promise comes back with it.",
			"{mc} only meant to pass through {place}. Then {object} turned up, and leaving stopped being simple.",
			"{mc} arrives in {place} carrying {object} — the one piece everyone believed was lost for good.",
			"Nobody in {place} expected {mc} back, least of all with {object} in hand.",
			"A single message brings {mc} back to {place}, where {object} has been waiting longer than anyone admits.",
			"{mc} swore {place} was finished business, until {object} turned up again.",
			"Years after leaving {place}, {mc} walks back in holding {object} and a story nobody wants to hear.",
			"In {place}, {mc} finds {object} exactly where it was left — and that is the problem.",
		}
		hooks = map[string][]string{
			"romance": {
				"{other} is still there, still keeping score, and still the only person who can make {mc} stay.",
				"Every plan {mc} makes runs into {other}, and every old feeling turns out to be less old than expected.",
				"{other} wants an apology. {mc} wants a second chance. Neither is good at asking.",
			},
			"mystery": {
				"{other} knows more about that night than anyone, and has been lying about it ever since.",
				"Each answer {mc} digs up points at {other}, and each one contradicts the last.",
				"Someone in town is counting on {mc} giving up. {other} might be the only one who is not.",
			},
			"fantasy": {
				"The old magic is waking up, and {other} — rival, ally, warning — is already one step ahead.",
				"{other} guards the last gate, and the price of passing is a memory {mc} cannot afford to lose.",
				"Prophecies are cheap; surviving one is not, as {other} keeps reminding {mc}.",
			},
			"historical": {
				"At court, {other} smiles like an ally and schemes like an enemy, and {mc} must decide which is true.",
				"One wrong alliance will cost {mc} everything; {other} is offering exactly that alliance.",
				"{other} holds the seal, the army and the grudge. {mc} holds the truth, which is worth less every day.",
			},
			"thriller": {
				"{other} is watching, the clock is running, and every exit {mc} finds is already covered.",
				"One mistake and the whole thing collapses — {other} is making sure {mc} knows it.",
				"Trusting {other} might be the fastest way out, or the trap itself.",
			},
			"horror": {
				"{other} hears it too, which is somehow worse than hearing it alone.",
				"The rules are simple, {other} says: never answer, never follow, never stay past dark.",
				"Whatever followed {mc} home knows {other}'s name now.",
			},
			"comedy": {
				"{other} has a plan. It is a terrible plan, and somehow {mc} is already part of it.",
				"Between {other}'s schemes and a town full of busybodies, dignity is the first casualty.",
				"{mc} wanted a quiet life. {other} and the neighbours had other plans.",
			},
			"science-fiction": {
				"{other} decoded half the transmission and refuses to share the rest.",
				"The colony is running out of everything except secrets, and {other} keeps most of them.",
				"{mc} has one jump left and {other} has the only chart that might not kill them.",
			},
		}
		closings = []string{
			"Some debts are paid in coin. This one will be paid in truth.",
			"By the time the season turns, neither of them will be who they were.",
			"The past is patient, but it is done waiting.",
			"What was buried can be dug up. What it costs is another matter.",
			"One choice will settle everything — and ruin something either way.",
			"Home, it turns out, is the hardest place to escape.",
		}
	} else {
		openings = []string{
			"Ketika {mc} kembali ke {place}, kabar soal {object} beredar lagi, dan janji lama ikut terseret bersamanya.",
			"{mc} hanya berniat singgah sebentar di {place}. Lalu {object} ditemukan, dan pergi tidak lagi sesederhana itu.",
			"{mc} tiba di {place} sambil membawa {object} — benda yang selama ini dikira lenyap selamanya.",
			"Tidak ada yang menyangka {mc} akan kembali ke {place}, apalagi sambil membawa {object}.",
			"Satu pesan pendek membawa {mc} pulang ke {place}, tempat {object} menunggu lebih lama dari yang diakui siapa pun.",
			"{mc} sudah bersumpah urusannya dengan {place} selesai. {objectCap} ternyata berpendapat lain.",
			"Bertahun-tahun setelah meninggalkan {place}, {mc} kembali membawa {object} dan cerita yang tidak ingin didengar siapa pun.",
			"Di {place}, {mc} menemukan {object} persis di tempatnya dulu ditinggalkan — dan justru di situlah masalahnya.",
		}
		hooks = map[string][]string{
			"romance": {
				"{other} masih di sana, masih mengingat semuanya, dan masih satu-satunya orang yang bisa membuat {mc} bertahan.",
				"Setiap rencana {mc} selalu berpapasan dengan {other}, dan perasaan lama ternyata tidak setua yang dikira.",
				"{other} menunggu permintaan maaf. {mc} menginginkan kesempatan kedua. Keduanya sama-sama buruk dalam meminta.",
			},
			"mystery": {
				"{other} tahu lebih banyak soal malam itu daripada siapa pun, dan sejak itu tidak pernah berhenti berbohong.",
				"Setiap jawaban yang digali {mc} mengarah ke {other}, dan setiap jawaban bertentangan dengan yang sebelumnya.",
				"Seseorang di kota itu berharap {mc} menyerah. {other} mungkin satu-satunya yang tidak.",
			},
			"fantasy": {
				"Sihir lama mulai bangkit, dan {other} — saingan, sekutu, peringatan — sudah selangkah lebih dulu.",
				"{other} menjaga gerbang terakhir, dan harga untuk melewatinya adalah kenangan yang tidak sanggup dilepas {mc}.",
				"Ramalan itu murah; selamat darinya yang mahal, begitu {other} terus mengingatkan {mc}.",
			},
			"historical": {
				"Di istana, {other} tersenyum seperti sekutu dan bersiasat seperti musuh, dan {mc} harus memutuskan mana yang benar.",
				"Satu persekutuan yang salah akan merenggut segalanya dari {mc}; {other} menawarkan persis persekutuan itu.",
				"{other} memegang cap, pasukan, dan dendamnya. {mc} memegang kebenaran, yang nilainya menyusut setiap hari.",
			},
			"thriller": {
				"{other} sedang mengawasi, waktu terus berjalan, dan setiap jalan keluar yang ditemukan {mc} sudah dijaga.",
				"Satu kesalahan dan semuanya runtuh — {other} memastikan {mc} tahu itu.",
				"Mempercayai {other} mungkin jalan keluar tercepat, atau justru jebakannya sendiri.",
			},
			"horror": {
				"{other} juga mendengarnya, dan itu entah kenapa lebih buruk daripada mendengarnya sendirian.",
				"Aturannya sederhana, kata {other}: jangan menjawab, jangan mengikuti, jangan tinggal sampai gelap.",
				"Apa pun yang mengikuti {mc} pulang kini tahu nama {other}.",
			},
			"comedy": {
				"{other} punya rencana. Rencana yang buruk, dan entah bagaimana {mc} sudah termasuk di dalamnya.",
				"Di antara siasat {other} dan warga yang suka ikut campur, harga diri adalah korban pertama.",
				"{mc} menginginkan hidup yang tenang. {other} dan para tetangga punya rencana lain.",
			},
			"science-fiction": {
				"{other} berhasil membaca separuh transmisi itu dan menolak membagikan sisanya.",
				"Koloni itu kehabisan segalanya kecuali rahasia, dan {other} menyimpan sebagian besarnya.",
				"{mc} hanya punya satu lompatan tersisa, dan {other} memegang satu-satunya peta yang mungkin tidak membunuh mereka.",
			},
		}
		closings = []string{
			"Sebagian utang dibayar dengan koin. Yang ini akan dibayar dengan kebenaran.",
			"Sebelum musim berganti, tidak satu pun dari mereka akan tetap sama.",
			"Masa lalu memang sabar, tapi kesabarannya sudah habis.",
			"Yang terkubur bisa digali lagi. Harganya adalah perkara lain.",
			"Satu pilihan akan menyelesaikan semuanya — dan merusak sesuatu, apa pun hasilnya.",
			"Pulang, ternyata, adalah tempat yang paling sulit ditinggalkan.",
		}
	}
	genreHooks, ok := hooks[genre]
	if !ok { // contemporary, drama, anything unmapped
		if lang == "en" {
			genreHooks = []string{
				"{other} has built a life on the version of events {mc} is about to ruin.",
				"Between family expectations and {other}'s silence, {mc} has to choose what to save first.",
				"{other} asks for one favour. It is never just one favour.",
			}
		} else {
			genreHooks = []string{
				"{other} sudah membangun hidupnya di atas versi kejadian yang akan dirusak {mc}.",
				"Di antara tuntutan keluarga dan diamnya {other}, {mc} harus memilih apa yang diselamatkan lebih dulu.",
				"{other} meminta satu bantuan. Dan bantuan tidak pernah hanya satu.",
			}
		}
	}
	replacer := strings.NewReplacer(
		"{mc}", mc, "{other}", other, "{place}", place, "{object}", object,
		// Sentence-initial object must be capitalized: the lowercase
		// bank entries produced "...selesai. tiket kereta ternyata
		// berpendapat lain." in seeded rows (migration 000027
		// repairs rows already stored that way).
		"{objectCap}", capitalizeFirst(object),
	)
	return replacer.Replace(pick(r, openings) + " " + pick(r, genreHooks) + " " + pick(r, closings))
}

func capitalizeFirst(s string) string {
	if s == "" {
		return s
	}
	r := []rune(s)
	r[0] = []rune(strings.ToUpper(string(r[0])))[0]
	return string(r)
}

// synopsisBroken reports the broken shapes audits actually found in
// seeded rows, so generate() can redraw instead of storing one:
//   - a duplicated sentence inside one synopsis ("... . ... ." with
//     the same sentence twice — "Harapan dan Luka" in Maulana's DB);
//   - a lowercase sentence start ("...selesai. tiket kereta ...");
//   - a place-preposition opening with a person as the "place"
//     ("Di Rani tidak pernah…" — template arguments swapped);
//   - leftover placeholders / fmt artifacts.
//
// Migration 000027 applies the same checks to rows already stored.
func synopsisBroken(s string) bool {
	if strings.Contains(s, "%!") || strings.Contains(s, "{") {
		return true
	}
	if brokenOpeningRe.MatchString(s) || lowercaseSentenceRe.MatchString(s) {
		return true
	}
	seen := map[string]bool{}
	for _, sentence := range strings.Split(s, ". ") {
		sentence = strings.TrimSpace(strings.TrimSuffix(sentence, "."))
		if sentence == "" {
			continue
		}
		if seen[sentence] {
			return true
		}
		seen[sentence] = true
	}
	return false
}

// --- chapter prose ---------------------------------------------------------

var sentencesID = []string{
	"Pagi itu {place} terasa lebih sunyi dari biasanya, seolah kota menahan napas sebelum sesuatu berubah.",
	"{name} menatap {object} di tangannya, berusaha mengingat kapan terakhir kali benda itu terasa begitu berat.",
	"Kata-kata {other} semalam masih terngiang, dan {name} tahu tidak ada jawaban yang benar-benar aman.",
	"Hujan turun pelan di luar jendela, mengetuk kaca dengan ritme yang membuat pikiran sulit diam.",
	"\"Kau yakin soal ini?\" tanya {other} akhirnya, memecah diam yang sudah terlalu lama.",
	"{name} mengangguk, meski tangannya sedikit gemetar. Keputusan ini tidak bisa ditarik kembali.",
	"Di ujung jalan, lampu-lampu mulai menyala satu per satu, dan {place} berubah menjadi tempat yang berbeda.",
	"Ada hal-hal yang hanya bisa dipahami setelah semuanya terlambat, dan {name} mulai menyadari itu sekarang.",
	"{other} tertawa kecil, bukan karena lucu, melainkan karena lega akhirnya ada yang berani bicara.",
	"Surat itu sudah dibaca {name} tiga kali, dan setiap kali ada kalimat yang terasa baru.",
	"\"Kalau kita berhenti sekarang, kita tidak akan pernah tahu,\" kata {name} sambil berdiri.",
	"Angin membawa bau tanah basah dan kenangan yang selama ini sengaja dikubur dalam-dalam.",
	"{name} teringat pesan ibunya bertahun-tahun lalu: jangan pernah menandatangani apa pun saat sedang marah.",
	"Ruangan itu berbau kertas tua dan kopi yang sudah dingin sejak siang.",
	"{other} meletakkan {object} di meja, tepat di antara mereka, seperti tantangan yang tidak diucapkan.",
	"Untuk sesaat, tidak ada yang bergerak. Bahkan jam dinding terdengar lebih keras dari biasanya.",
	"{name} tahu, begitu pintu itu dibuka, tidak ada jalan pulang yang sama seperti sebelumnya.",
	"\"Aku tidak minta kau percaya,\" ujar {other}. \"Aku cuma minta kau dengarkan sampai selesai.\"",
	"Di luar, {place} terus berjalan seperti biasa, tidak peduli pada dua orang yang hidupnya sedang berubah.",
	"Kenangan itu datang tanpa diundang: tawa di dapur, janji di beranda, dan perpisahan yang tidak pernah direncanakan.",
	"{name} menarik napas panjang. \"Baik. Ceritakan semuanya. Dari awal.\"",
	"Ada ketakutan yang membuat orang lari, dan ada ketakutan yang justru membuat orang bertahan. {name} merasakan yang kedua.",
	"Teleponnya bergetar untuk keempat kalinya. Nama yang sama. {name} membiarkannya sampai berhenti sendiri.",
	"{other} menunjuk ke arah bukit. \"Di sanalah semuanya bermula, dan di sanalah kita harus mengakhirinya.\"",
	"Malam turun lebih cepat dari perkiraan, dan bayangan-bayangan mulai mengambil bentuk yang tidak wajar.",
	"\"Kau berubah,\" kata {other} pelan. {name} tersenyum tipis. \"Kita semua berubah. Bedanya, aku mengakuinya.\"",
	"Benda itu, {object}, ternyata menyimpan lebih banyak cerita daripada yang pernah diceritakan siapa pun.",
	"Langkah {name} melambat di depan rumah lama itu. Catnya mengelupas, tapi pintunya masih sama.",
	"Jika ada satu hal yang dipelajari {name} tahun ini, itu adalah bahwa diam juga sebuah jawaban.",
	"{other} mengulurkan tangan. Ragu-ragu, {name} menyambutnya. Kadang, keberanian memang sesederhana itu.",
}

var sentencesEN = []string{
	"That morning {place} felt quieter than usual, as if the town were holding its breath before something changed.",
	"{name} turned {object} over in both hands, trying to remember when it had last felt this heavy.",
	"What {other} had said the night before still echoed, and {name} knew there was no truly safe answer.",
	"Rain tapped softly against the window, a rhythm that made it impossible to keep a clear head.",
	"\"Are you sure about this?\" {other} asked at last, breaking a silence that had lasted too long.",
	"{name} nodded, even though both hands were trembling slightly. There was no taking this decision back.",
	"Down the street the lamps came on one by one, and {place} became a different place entirely.",
	"Some things only make sense after it is too late, and {name} was beginning to understand that now.",
	"{other} laughed quietly, not because it was funny, but because someone had finally dared to speak.",
	"{name} had read the letter three times, and every time a different sentence stood out.",
	"\"If we stop now, we will never know,\" {name} said, standing up.",
	"The wind carried the smell of wet earth and memories that had been buried on purpose.",
	"{name} remembered the old warning: never sign anything while you are angry.",
	"The room smelled of old paper and coffee that had gone cold hours ago.",
	"{other} set {object} on the table between them, like a challenge neither wanted to name.",
	"For a moment nobody moved. Even the wall clock sounded louder than it should.",
	"{name} knew that once that door opened, there would be no road back to how things were.",
	"\"I am not asking you to believe me,\" {other} said. \"Only to listen to the end.\"",
	"Outside, {place} went on as always, indifferent to two lives quietly changing direction.",
	"The memory arrived uninvited: laughter in a kitchen, a promise on a porch, a goodbye nobody had planned.",
	"{name} took a long breath. \"All right. Tell me everything. From the beginning.\"",
	"Some fears make people run, and some make them stay. {name} felt the second kind settle in.",
	"The phone buzzed for the fourth time. The same name. {name} let it ring itself out.",
	"{other} pointed toward the hill. \"That is where it started, and that is where we finish it.\"",
	"Night fell faster than expected, and the shadows began to take unfamiliar shapes.",
	"\"You have changed,\" {other} said softly. {name} smiled faintly. \"We all have. I just admit it.\"",
	"It turned out {object} held more stories than anyone had ever told.",
	"{name} slowed in front of the old house. The paint was peeling, but the door was the same.",
	"If {name} had learned one thing this year, it was that silence is also an answer.",
	"{other} held out a hand. After a moment, {name} took it. Sometimes courage really is that simple.",
}

func fill(template, name, other, place, object string) string {
	replacer := strings.NewReplacer(
		"{name}", name, "{other}", other, "{place}", place, "{object}", object,
	)
	return replacer.Replace(template)
}

func makeBody(r *rand.Rand, lang, genre, mc, other, place, object string, chapter int) string {
	bank := sentencesID
	if lang == "en" {
		bank = sentencesEN
	}
	paragraphs := 9 + r.Intn(6) // 9..14 paragraphs
	// Shuffle a copy and draw without replacement so a chapter never
	// repeats the same sentence (audit: duplicated prose read as
	// generated filler). Bank has 30 sentences; a chapter needs at
	// most 14*5=70 slots, so reshuffle when the pool runs dry while
	// avoiding an immediate repeat across the seam.
	pool := append([]string(nil), bank...)
	r.Shuffle(len(pool), func(a, b int) { pool[a], pool[b] = pool[b], pool[a] })
	next := 0
	draw := func() string {
		if next >= len(pool) {
			last := pool[len(pool)-1]
			r.Shuffle(len(pool), func(a, b int) { pool[a], pool[b] = pool[b], pool[a] })
			if pool[0] == last && len(pool) > 1 {
				pool[0], pool[1] = pool[1], pool[0]
			}
			next = 0
		}
		s := pool[next]
		next++
		return s
	}
	var b strings.Builder
	for p := 0; p < paragraphs; p++ {
		sentences := 3 + r.Intn(3)
		for s := 0; s < sentences; s++ {
			if s > 0 {
				b.WriteString(" ")
			}
			b.WriteString(fill(draw(), mc, other, place, object))
		}
		if p < paragraphs-1 {
			b.WriteString("\n\n")
		}
	}
	return b.String()
}

var chapterTitlesID = []string{
	"Awal yang Tidak Direncanakan", "Surat Tanpa Nama", "Pertemuan di Ujung Jalan",
	"Janji yang Tertunda", "Rahasia Kecil", "Hujan Pertama", "Pintu yang Terkunci",
	"Kabar dari Jauh", "Keputusan Sulit", "Bayangan Masa Lalu", "Tanda-Tanda",
	"Percakapan Tengah Malam", "Jalan Pulang", "Yang Hilang dan Ditemukan",
	"Ujian Pertama", "Nama yang Disebut", "Langkah Berani", "Diam yang Berisik",
	"Pertemuan Kembali", "Harga Sebuah Kebenaran", "Malam yang Panjang",
	"Surat Terakhir", "Pilihan Terakhir", "Fajar Baru", "Yang Tersisa",
	"Berani Melangkah", "Titik Balik", "Pengakuan", "Akhir yang Awal",
	"Rumah yang Menunggu",
}
var chapterTitlesEN = []string{
	"An Unplanned Beginning", "The Unsigned Letter", "Meeting at the End of the Road",
	"A Promise Postponed", "A Small Secret", "First Rain", "The Locked Door",
	"News from Afar", "A Hard Decision", "Shadows of the Past", "Signs",
	"A Midnight Conversation", "The Way Home", "Lost and Found",
	"The First Test", "A Name Spoken Aloud", "A Brave Step", "Loud Silence",
	"The Reunion", "The Price of Truth", "A Long Night",
	"The Last Letter", "The Final Choice", "A New Dawn", "What Remains",
	"Daring to Move", "The Turning Point", "Confession", "An Ending That Begins",
	"The House That Waits",
}

func chapterTitles(r *rand.Rand, lang string, count int) []string {
	bank := chapterTitlesID
	if lang == "en" {
		bank = chapterTitlesEN
	}
	pool := append([]string(nil), bank...)
	r.Shuffle(len(pool), func(a, b int) { pool[a], pool[b] = pool[b], pool[a] })
	out := make([]string, count)
	for i := 0; i < count; i++ {
		out[i] = pool[i%len(pool)]
	}
	return out
}
