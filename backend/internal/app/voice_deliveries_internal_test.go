package app

// WebM/Opus sniffing for browser MediaRecorder takes: pure logic,
// no DB. A renamed Matroska or Vorbis-only file must not pass as a
// voice take, and stored .webm names must stream as audio.

import "testing"

func ebmlHead(docType, codec string) []byte {
	head := []byte{0x1a, 0x45, 0xdf, 0xa3, 0x42, 0x82}
	head = append(head, []byte(docType)...)
	head = append(head, 0x86)
	head = append(head, []byte(codec)...)
	return append(head, make([]byte, 64)...)
}

func TestAudioExtensionWebmOpus(t *testing.T) {
	webm := ebmlHead("webm", "A_OPUS")
	if ext, ok := audioExtension(webm, "video/webm", "take-1.webm"); !ok || ext != ".webm" {
		t.Fatalf("webm/opus take rejected: %q %v", ext, ok)
	}
	if _, ok := audioExtension(ebmlHead("matroska", "A_OPUS"), "video/webm", "take.webm"); ok {
		t.Fatal("matroska renamed .webm accepted")
	}
	if _, ok := audioExtension(ebmlHead("webm", "A_VORBIS"), "audio/webm", "take.webm"); ok {
		t.Fatal("vorbis-only webm accepted (opus required)")
	}
	if _, ok := audioExtension([]byte("not audio at all"), "audio/webm", "take.webm"); ok {
		t.Fatal("non-EBML bytes accepted as webm")
	}
	if _, ok := audioExtension(webm, "video/webm", "take.mp3"); ok {
		t.Fatal("webm bytes with .mp3 name accepted")
	}
}

func TestAudioNameAndContentTypeWebm(t *testing.T) {
	name := "0123456789abcdef0123456789abcdef.webm"
	if !audioNameRe.MatchString(name) {
		t.Fatal("stored webm name rejected by audioNameRe")
	}
	if got := audioContentType(name); got != "audio/webm; codecs=opus" {
		t.Fatalf("webm content type = %q", got)
	}
	if got := audioContentType("x.mp3"); got != "audio/mpeg" {
		t.Fatalf("mp3 content type = %q", got)
	}
	if audioNameRe.MatchString("../../etc/passwd.webm") {
		t.Fatal("path traversal name accepted")
	}
}
