package main

// Original generated content banks for the dev seed. Everything here is
// written for Novelovia debugging: no copied text, no lorem ipsum.
// Sentences are template-varied prose so reader/search debugging feels
// like real chapters.

import (
	"fmt"
	"math/rand"
	"strings"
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
	"the last station on the line", "a city that never quite sleeps",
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
			return []string{"an old photograph", "a train ticket", "the family house", "a handwritten recipe"}
		}
	}
	switch genre {
	case "fantasy":
		return []string{"kunci perak", "batu bara api", "kitab mantra tua", "mahkota yang retak"}
	case "mystery", "thriller", "horror":
		return []string{"amplop tersegel", "buku kas yang hilang", "kunci kuningan", "surat tanpa nama"}
	case "science-fiction":
		return []string{"sinyal itu", "inti mesin yang rusak", "arsip terakhir", "kotak hitam"}
	default:
		return []string{"foto lama", "tiket kereta", "rumah keluarga", "resep tulisan tangan"}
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

func makeTitle(r *rand.Rand, genre, lang string) string {
	if lang == "en" {
		n := pick(r, titleNounsEN[genre])
		n2 := pick(r, titleNounsEN[genre])
		name := pick(r, namesEN)
		place := pick(r, placesEN)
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
	name := pick(r, namesID)
	place := pick(r, placesID)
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

// Every template MUST take exactly 4 verbs in mc, place, object, other
// order — a 3-verb template leaks a Go fmt EXTRA-arg artifact into synopses.
func makeSynopsis(r *rand.Rand, lang, genre, mc, other, place, object string) string {
	if lang == "en" {
		templates := []string{
			"When %s returns to %s, %s resurfaces and drags an old promise back into the light. %s is the only one who knows why it was buried, and the truth will cost them both more than either expected.",
			"%s never planned to stay in %s. Then %s appeared, %s started asking questions, and leaving became the one thing neither of them could do.",
			"%s arrives in %s holding %s, the one piece everyone thought was lost. %s holds the grudge, and the past is done waiting for either of them.",
		}
		return fmt.Sprintf(pick(r, templates), mc, place, object, other)
	}
	templates := []string{
		"Ketika %s kembali ke %s, %s muncul lagi dan menyeret janji lama ke permukaan. Hanya %s yang tahu kenapa benda itu disembunyikan, dan kebenarannya akan menuntut harga yang tidak pernah mereka bayangkan.",
		"%s tidak pernah berencana tinggal lama di %s. Lalu %s ditemukan, %s mulai bertanya-tanya, dan pergi menjadi satu-satunya hal yang tidak bisa mereka lakukan.",
		"%s tiba di %s sambil membawa %s, potongan yang selama ini dikira hilang. %s memegang dendamnya, dan masa lalu sudah selesai menunggu mereka berdua.",
	}
	return fmt.Sprintf(pick(r, templates), mc, place, object, other)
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
