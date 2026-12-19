package main

// Original seed content for seedall. Every name, novel, synopsis,
// chapter, post and job text here was written for this seed; nothing
// is copied from a published work.

type person struct {
	role     string // reader|author|editor|translator|voice|illustrator|partner
	name     string // display / pen name
	fullName string
	username string
	bio      string
	lang     string
}

var people = []person{
	// Pembaca
	{"reader", "Senja Pembaca", "Sari Wulandari", "senja_pembaca", "Pembaca romansa dan fantasi. Suka bab yang ditutup dengan cliffhanger yang sopan.", "id"},
	{"reader", "Raka", "Raka Pradana", "raka_baca", "Kolektor cerita misteri. Baca tiap malam sebelum tidur.", "id"},
	{"reader", "Maya Lestari", "Maya Lestari", "maya_lestari", "Suka novel sejarah dan drama keluarga yang hangat.", "id"},
	{"reader", "Dimas Arya", "Dimas Arya Nugraha", "dimas_arya", "Pembaca thriller dan fiksi ilmiah, tim teori di kolom komentar.", "id"},
	{"reader", "Nadia Putri", "Nadia Putri Ayu", "nadia_putri", "Baru mulai baca webnovel, lagi jatuh cinta sama genre kontemporer.", "id"},
	// Penulis
	{"author", "Aksara Senja", "Dewi Anggraini", "aksara_senja", "Menulis romansa perkotaan tentang orang-orang yang belajar pulang.", "id"},
	{"author", "Bara Lintar", "Bara Lintar Saputra", "bara_lintar", "Penulis fantasi epik dan sistem sihir yang masuk akal.", "id"},
	{"author", "Kirana Wening", "Kirana Wening Ayu", "kirana_wening", "Misteri, kota kecil, dan rahasia yang disimpan terlalu lama.", "id"},
	{"author", "Tegar Samudra", "Tegar Samudra Putra", "tegar_samudra", "Menulis thriller maritim dan drama pelabuhan.", "id"},
	{"author", "Laras Manik", "Laras Manik Sari", "laras_manik", "Drama keluarga dan fiksi sejarah dari tanah Jawa.", "id"},
	// Editor
	{"editor", "Rina Editor", "Rina Kartika Sari", "rina_editor", "Editor struktural, fokus alur dan konsistensi tokoh.", "id"},
	{"editor", "Fajar Nugroho", "Fajar Nugroho", "fajar_editor", "Editor bahasa, tajam di dialog dan ritme kalimat.", "id"},
	{"editor", "Sinta Maharani", "Sinta Maharani", "sinta_editor", "Membantu penulis merapikan outline sampai bab terakhir.", "id"},
	{"editor", "Bagus Wirawan", "Bagus Wirawan", "bagus_editor", "Editor genre fantasi dan fiksi ilmiah.", "id"},
	{"editor", "Intan Permata", "Intan Permata Sari", "intan_editor", "Editor romansa dan drama, pendamping penulis pemula.", "id"},
	// Translator
	{"translator", "Yuki Translator", "Yuki Amelia", "yuki_translator", "Penerjemah ID-EN, spesialis romansa dan fantasi.", "id"},
	{"translator", "Arman Hakim", "Arman Hakim", "arman_translator", "Menerjemahkan misteri dan thriller ke bahasa Inggris.", "id"},
	{"translator", "Clara Wijaya", "Clara Wijaya", "clara_translator", "Translator EN-ID, menjaga rasa humor tetap hidup.", "id"},
	{"translator", "Rizky Ramadhan", "Rizky Ramadhan", "rizky_translator", "Penerjemah webnovel, cepat dan konsisten istilah.", "id"},
	{"translator", "Sarah Limanto", "Sarah Limanto", "sarah_translator", "ID-EN untuk drama dan kontemporer.", "id"},
	// Voice over
	{"voice", "Nara Suara", "Nara Prameswari", "nara_suara", "Narator audiobook, suara hangat untuk romansa dan drama.", "id"},
	{"voice", "Galih Prasetyo", "Galih Prasetyo", "galih_suara", "Pengisi suara bariton untuk fantasi dan thriller.", "id"},
	{"voice", "Ayu Lestari VO", "Ayu Lestari", "ayu_suara", "Narator dua bahasa, Indonesia dan Inggris.", "id"},
	{"voice", "Rian Hartono", "Rian Hartono", "rian_suara", "Suara karakter untuk misteri dan horor ringan.", "id"},
	{"voice", "Tania Kusuma", "Tania Kusuma", "tania_suara", "Narator kontemporer, tempo santai dan jelas.", "id"},
	// Ilustrator
	{"illustrator", "Pena Langit", "Putri Langit Maharani", "pena_langit", "Ilustrator cover anime dan semi-realistis.", "id"},
	{"illustrator", "Damar Art", "Damar Wicaksono", "damar_art", "Cover fantasi gelap dan tipografi berani.", "id"},
	{"illustrator", "Sakura Lines", "Sakura Dewi", "sakura_lines", "Ilustrasi romansa lembut, warna pastel.", "id"},
	{"illustrator", "Kala Visual", "Kala Nugraha", "kala_visual", "Desain cover minimalis dan logo novel.", "id"},
	{"illustrator", "Rembulan Art", "Rembulan Sari", "rembulan_art", "Cover sejarah dan drama dengan detail ornamen.", "id"},
	// Partner
	{"partner", "Cakra Media", "Cakra Media Kreatif", "cakra_media", "Mitra adaptasi drama pendek dan audio.", "id"},
	{"partner", "Arunika Studio", "Arunika Studio", "arunika_studio", "Studio animasi dan adaptasi cerita.", "id"},
	{"partner", "Bumi Pustaka", "Bumi Pustaka", "bumi_pustaka", "Penerbit mitra untuk edisi cetak.", "id"},
	{"partner", "Langit Audio", "Langit Audio", "langit_audio", "Produksi audiobook dan drama audio.", "id"},
	{"partner", "Teras Kreatif", "Teras Kreatif", "teras_kreatif", "Agensi lisensi dan adaptasi IP.", "id"},
}

type seedNovel struct {
	slug, title, genre, synopsis, status string
	authorIdx                            int // index into author people (0..4)
	cost                                 int // unlock cost locked chapters
	hero                                 string
	place                                string
}

var seedNovels = []seedNovel{
	{"seed-surat-di-peron-terakhir", "Surat di Peron Terakhir", "romance", "Setiap Jumat sore, Nara menemukan surat tanpa nama di bangku peron yang sama. Surat-surat itu tahu terlalu banyak tentang hidupnya, dan penulisnya selalu selangkah lebih dulu. Ketika kereta terakhir musim ini diumumkan, Nara harus memilih: berhenti membaca, atau akhirnya membalas.", "ongoing", 0, 10, "Nara", "stasiun kota"},
	{"seed-kedai-kopi-pukul-lima", "Kedai Kopi Pukul Lima", "contemporary", "Kedai kopi kecil milik Bimo hanya buka pukul lima sore sampai tengah malam, dan pelanggannya selalu orang-orang yang sedang menghindari sesuatu. Termasuk Sinta, mantan tunangannya, yang datang setiap hari dan memesan menu yang sama.", "ongoing", 0, 5, "Bimo", "kedai kopi di gang sempit"},
	{"seed-penjaga-menara-abu", "Penjaga Menara Abu", "fantasy", "Menara Abu menjaga perbatasan antara kerajaan dan tanah mati selama tiga ratus tahun. Ketika penjaga terakhirnya wafat tanpa penerus, seorang pencuri peta bernama Raka dipaksa naik dan menyalakan api yang tidak boleh padam.", "ongoing", 1, 15, "Raka", "Menara Abu"},
	{"seed-sumpah-di-bawah-bulan-retak", "Sumpah di Bawah Bulan Retak", "fantasy", "Bulan di atas Kerajaan Veyra retak seratus tahun lalu, dan sihir ikut bocor ke mana-mana. Pemburu hadiah bernama Sela dibayar untuk menemukan pecahan terbesarnya, sebelum kultus Bulan Utuh menemukannya lebih dulu.", "completed", 1, 10, "Sela", "Kerajaan Veyra"},
	{"seed-rumah-di-ujung-gang-kenanga", "Rumah di Ujung Gang Kenanga", "mystery", "Rumah kosong di ujung Gang Kenanga tidak pernah dijual, tidak pernah ditempati, tapi lampunya menyala setiap malam Jumat. Wartawan lokal Dita mulai bertanya, dan satu per satu tetangga berhenti menjawab.", "ongoing", 2, 10, "Dita", "Gang Kenanga"},
	{"seed-arsip-orang-yang-hilang", "Arsip Orang yang Hilang", "thriller", "Di ruang arsip kepolisian kota kecil, berkas orang hilang bertambah satu setiap tahun, selalu di tanggal yang sama. Arsiparis baru bernama Fajar menemukan pola yang tidak pernah dicatat siapa pun.", "ongoing", 2, 15, "Fajar", "ruang arsip kota"},
	{"seed-pelabuhan-tanpa-nama", "Pelabuhan Tanpa Nama", "thriller", "Kapal kargo yang tenggelam dua puluh tahun lalu tiba-tiba muncul di radar, bergerak menuju pelabuhan. Kapten muda bernama Arga harus memutuskan apakah sinyal itu kesalahan alat, atau sesuatu yang pulang.", "ongoing", 3, 10, "Arga", "pelabuhan utara"},
	{"seed-anak-badai", "Anak Badai", "drama", "Tumbuh di kampung nelayan, Laras belajar membaca cuaca lebih dulu daripada membaca buku. Ketika badai terbesar dalam ingatan kampung datang, pengetahuannya menyelamatkan banyak orang, tapi tidak semua yang ia sayangi.", "completed", 3, 5, "Laras", "kampung nelayan"},
	{"seed-taman-di-belakang-keraton", "Taman di Belakang Keraton", "historical", "Tahun 1912, seorang juru taman muda bernama Wening merawat taman belakang keraton dan menyimpan surat-surat yang tidak boleh dibaca siapa pun. Di antara bunga dan politik istana, ia belajar harga sebuah kesetiaan.", "ongoing", 4, 10, "Wening", "taman keraton"},
	{"seed-warisan-rumah-kayu", "Warisan Rumah Kayu", "drama", "Tiga bersaudara yang sudah sepuluh tahun tidak bicara dipaksa pulang untuk membagi warisan rumah kayu peninggalan ibu mereka. Rumah itu menyimpan lebih dari sekadar perabot tua.", "ongoing", 4, 10, "Mira", "rumah kayu di lereng bukit"},
}

var chapterTitles = []string{
	"Awal yang Tidak Biasa", "Tanda Pertama", "Orang Asing Itu", "Rahasia Kecil",
	"Jalan Pulang yang Berbeda", "Surat Tanpa Nama", "Pertemuan Kedua", "Harga Sebuah Janji",
	"Bayangan di Balik Pintu", "Keputusan Sulit", "Malam yang Panjang", "Titik Balik",
}

// Paragraph banks; {hero} and {place} placeholders. Combined deterministically.
var paraOpen = []string{
	"Pagi itu {hero} bangun lebih awal dari biasanya, dan untuk pertama kalinya dalam berminggu-minggu, {place} terasa berbeda.",
	"Ada hari-hari ketika {hero} merasa hidupnya berjalan seperti kereta yang terlambat: tetap bergerak, tapi tidak pernah benar-benar tiba.",
	"{hero} selalu percaya bahwa {place} menyimpan rahasia untuk orang yang sabar menunggu. Hari itu, kesabaran itu akhirnya diuji.",
	"Kalau ada satu hal yang {hero} pelajari dari {place}, itu adalah bahwa tidak semua pertanyaan butuh jawaban hari ini juga.",
	"Angin sore membawa bau hujan ke {place}, dan {hero} tahu malam ini tidak akan sama seperti malam-malam sebelumnya.",
	"{hero} menatap {place} dari kejauhan, menghitung dalam hati berapa banyak hal yang berubah sejak terakhir kali ia benar-benar memperhatikan.",
}

var paraMid = []string{
	"\"Kau yakin soal ini?\" tanya seseorang di belakangnya. {hero} tidak langsung menjawab, karena jawaban yang jujur selalu butuh waktu lebih lama daripada jawaban yang aman.",
	"Di {place}, kabar menyebar lebih cepat daripada angin. Sebelum matahari turun, semua orang sudah mendengar versi cerita yang berbeda-beda, dan tidak satu pun yang sepenuhnya benar.",
	"{hero} mengingat pesan terakhir yang ia terima, membacanya sekali lagi, lalu menyimpannya kembali. Beberapa kata memang lebih berat ketika dibaca untuk kedua kalinya.",
	"Orang-orang di {place} punya kebiasaan lama: mereka tidak bertanya langsung, tapi mereka memperhatikan. Dan perhatian, bagi {hero}, kadang terasa lebih tajam daripada pertanyaan.",
	"\"Aku tidak minta kau percaya,\" katanya pelan. \"Aku cuma minta kau dengarkan dulu sampai selesai.\" {hero} mengangguk, meski dadanya terasa sesak.",
	"Setiap sudut {place} menyimpan kenangan yang tidak pernah benar-benar pergi. {hero} berjalan melewatinya satu per satu, seperti membalik halaman buku yang sudah hafal di luar kepala.",
	"Keputusan itu sebenarnya sederhana. Yang membuatnya sulit adalah semua hal yang harus ditinggalkan di belakangnya, dan {hero} belum siap menghitung satu per satu.",
	"Di tengah keramaian {place}, {hero} justru merasa paling sendirian. Bukan karena tidak ada orang, tapi karena tidak ada satu pun yang tahu apa yang sedang ia pikirkan.",
	"\"Kalau kita mundur sekarang, kita tidak akan pernah tahu,\" kata {hero} akhirnya. Suaranya tenang, jauh lebih tenang daripada yang ia rasakan.",
	"Waktu berjalan aneh di {place}. Satu jam bisa terasa seperti sekejap, dan satu menit bisa terasa seperti semalaman penuh.",
}

var paraClose = []string{
	"Ketika akhirnya {hero} melangkah pergi dari {place}, langkahnya tidak lagi ragu. Bukan karena semua pertanyaan terjawab, tapi karena ia tahu pertanyaan mana yang harus dijawab lebih dulu.",
	"Malam turun perlahan di {place}. {hero} menutup hari itu dengan satu kepastian kecil: besok, apa pun yang terjadi, ia tidak akan berpura-pura tidak tahu lagi.",
	"Dan untuk pertama kalinya, {hero} tersenyum tanpa alasan yang jelas. Di {place}, itu saja sudah cukup untuk disebut awal yang baik.",
	"{hero} tahu perjalanan ini masih panjang. Tapi di {place}, malam itu, ia berhenti berlari dari dirinya sendiri.",
}

var commentBodies = []string{
	"Bab ini pelan tapi nempel banget. Dialog terakhirnya kena.",
	"Akhirnya ada perkembangan! Ditunggu bab berikutnya, jangan lama-lama ya.",
	"Aku baca ulang bagian tengah dua kali. Detail kecilnya rapi.",
	"Tokoh utamanya makin manusiawi di bab ini. Suka.",
	"Cliffhanger-nya sopan tapi tetap bikin penasaran. Lanjut!",
	"Deskripsi tempatnya hidup banget, berasa ikut ada di sana.",
	"Bab favoritku sejauh ini. Emosinya dapat tanpa lebay.",
	"Teori: orang asing itu pasti kenal masa lalu tokoh utama. Kita lihat saja.",
}

var postBodies = []string{
	"Bab baru sudah terbit. Terima kasih untuk semua yang masih mengikuti cerita ini dari awal, kalian alasan aku tetap menulis tiap minggu.",
	"Lagi riset untuk bab berikutnya. Ada rekomendasi bacaan soal kota pelabuhan tua?",
	"Cover baru untuk novelku sedang dikerjakan ilustrator. Tidak sabar menunjukkan hasilnya ke kalian.",
	"Pertanyaan untuk pembaca: kalian lebih suka bab panjang seminggu sekali, atau bab pendek tapi sering?",
	"Hari ini genap satu tahun aku menulis di Novelovia. Terima kasih sudah membaca, mengomentari, dan percaya pada cerita-cerita kecilku.",
	"Baru selesai mengedit bab yang paling sulit sejauh ini. Rasanya seperti melepas beban yang lama dipikul.",
	"Untuk penulis pemula yang sedang membaca ini: bab pertamamu tidak harus sempurna. Yang penting selesai, lalu perbaiki sambil jalan.",
	"Audiobook untuk novel pertamaku mulai direkam minggu ini. Dengar suaranya hidup rasanya aneh sekaligus membahagiakan.",
	"Terjemahan bahasa Inggris bab pertama sudah selesai. Semoga pembaca di luar sana bisa ikut jatuh cinta pada cerita ini.",
	"Jadwal rilis minggu ini tetap Jumat malam. Siapkan teh dan waktu luang kalian.",
	"Kadang satu komentar pembaca bisa mengubah arah satu bab penuh. Kalian luar biasa.",
	"Sedang membuka lowongan editor untuk novel berikutnya. Detailnya ada di halaman Pekerjaan.",
}

var jobDescriptions = map[string]string{
	"translation_direct":  "Mencari penerjemah Indonesia ke Inggris untuk novel ini. Target 20 bab pertama, gaya bahasa tetap hangat dan dialog tidak kaku. Glosarium istilah akan disediakan penulis.",
	"translation_share":   "Mencari penerjemah Indonesia ke Inggris dengan skema bagi hasil. Novel sedang berjalan dan pembaca versi Inggris sudah menunggu. Pembagian transparan dari pendapatan unlock.",
	"translation_bidding": "Mencari penerjemah Indonesia ke Inggris, silakan ajukan tawaran harga per 1.000 kata. Sampel terjemahan satu bab akan diminta sebelum kontrak dimulai.",
	"editor":              "Mencari editor pendamping untuk novel yang sedang berjalan. Fokus konsistensi tokoh, alur, dan ritme bab. Skema bagi hasil plus retainer bulanan kecil.",
	"cover":               "Butuh cover novel dengan nuansa ice blue dan tipografi bersih. Tokoh utama tidak perlu wajah detail, cukup siluet dan suasana tempat. Dua kali revisi termasuk.",
	"audiobook_direct":    "Mencari narator untuk audiobook 12 bab pertama. Suara hangat, tempo santai, rekaman bersih tanpa noise. Bayaran langsung per proyek.",
	"audiobook_share":     "Mencari pengisi suara audiobook dengan skema bagi hasil dari pendapatan novel. Cocok untuk narator yang ingin tumbuh bersama cerita ini.",
}
