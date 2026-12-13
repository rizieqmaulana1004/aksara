package app

import (
	"encoding/json"
	"regexp"
	"strings"
	"unicode/utf8"
)

// Chapter bodies are markdown-ish plain text, never HTML. The reader
// renders them as text, but we still strip raw HTML server-side on every
// write (createChapter, editChapter, deliverChapter) so stored content
// can never carry script/iframe/event-handler payloads into any future
// renderer. Markdown (**bold**, *italic*, ## headings, > quotes, ***
// scene breaks), bible tokens ([[bible:<uuid>|Name]]), and boxed text
// templates (::chat::/::dokumen::/::sistem::/::catatan:: + JSON,
// lib/textBoxes.ts) are untouched: none of them look like an HTML
// tag, and raw HTML inside a box payload is stripped like prose.

var (
	// HTML comments, including conditional-comment payloads.
	htmlCommentRe = regexp.MustCompile(`(?s)<!--.*?-->`)
	// Dangerous elements removed WITH their content: their inner text is
	// code/markup, not prose. The closing tag is optional so an
	// unclosed <script> swallows to end of body instead of leaking.
	// (One pattern per element: RE2 has no backreferences. Void
	// elements like <embed> are left to htmlTagRe below.)
	dangerousElementRes = func() []*regexp.Regexp {
		names := []string{"script", "style", "iframe", "object", "form",
			"svg", "math", "template", "noscript", "title", "head",
			"textarea", "select", "button", "video", "audio", "canvas"}
		res := make([]*regexp.Regexp, 0, len(names))
		for _, name := range names {
			res = append(res, regexp.MustCompile(
				`(?is)<`+name+`\b(?:[^'">]|"[^"]*"|'[^']*')*>(?:.*?</\s*`+name+`\s*>|.*$)`))
		}
		return res
	}()
	// Block-level tags become a line break so paragraphs survive.
	blockTagRe = regexp.MustCompile(
		`(?i)</?(p|div|br|hr|li|ul|ol|h[1-6]|blockquote|tr|table|section|article|header|footer)\b(?:[^'">]|"[^"]*"|'[^']*')*/?>`)
	// Any remaining raw tag (inline formatting, img with onerror, a
	// with href, unknown tags, ...). Attribute values may be quoted
	// and contain '>'. A bare '<' in prose ("a < b", "<3") has no
	// letter right after it and is left alone.
	htmlTagRe = regexp.MustCompile(
		`</?[a-zA-Z][a-zA-Z0-9-]*(?:[^'">]|"[^"]*"|'[^']*')*/?>`)
	// Processing instructions / declarations: <?php ... ?>, <!DOCTYPE ...>.
	htmlDeclRe = regexp.MustCompile(`(?s)<[?!][^>]*>`)
	// Markdown links/images pointing at scriptable schemes.
	unsafeLinkRe = regexp.MustCompile(
		`(?i)\]\(\s*(?:javascript|vbscript|data)\s*:`)
	// [[bible:<uuid>|Display Name]] and bare [[bible:<uuid>]] tokens.
	bibleTokenNamedRe = regexp.MustCompile(`\[\[bible:[^\]|]+\|([^\]]+)\]\]`)
	bibleTokenBareRe  = regexp.MustCompile(`\[\[bible:[^\]]+\]\]`)
	// A whitespace-delimited token that is pure markdown punctuation
	// (##, >, ***, ---, ...) is markup, not a word.
	markupOnlyRe = regexp.MustCompile(`^[#>*\-_=~` + "`" + `]+$`)
	// Boxed text template line: marker + compact JSON payload.
	textBoxLineRe = regexp.MustCompile(
		`^::(chat|dokumen|document|sistem|system|catatan|note)::\s*(\{.*\})$`)
)

// isTextBoxLine reports whether a stored line is a boxed template.
// A box is exactly one paragraph chunk however long its payload is,
// so chunkBody never splits it (paragraph-comment indexes stable).
func isTextBoxLine(line string) bool {
	return textBoxLineRe.MatchString(strings.TrimSpace(line))
}

// textBoxPlainText extracts the human text (sender names, titles,
// bubble/line bodies) from a box payload for word counting. The
// JSON keys and punctuation are markup, not words.
func textBoxPlainText(line string) (string, bool) {
	match := textBoxLineRe.FindStringSubmatch(strings.TrimSpace(line))
	if match == nil {
		return "", false
	}
	var payload map[string]any
	if err := json.Unmarshal([]byte(match[2]), &payload); err != nil {
		return "", false
	}
	var parts []string
	if title, ok := payload["t"].(string); ok {
		parts = append(parts, title)
	}
	if lines, ok := payload["l"].([]any); ok {
		for _, line := range lines {
			if text, ok := line.(string); ok {
				parts = append(parts, text)
			}
		}
	}
	if bubbles, ok := payload["b"].([]any); ok {
		for _, raw := range bubbles {
			bubble, ok := raw.(map[string]any)
			if !ok {
				continue
			}
			if from, ok := bubble["f"].(string); ok {
				parts = append(parts, from)
			}
			if text, ok := bubble["t"].(string); ok {
				parts = append(parts, text)
			}
		}
	}
	return strings.Join(parts, " "), true
}

// sanitizeChapterBody strips raw HTML from a chapter body while keeping
// the prose and the markdown/bible markup intact.
func sanitizeChapterBody(body string) string {
	body = strings.ReplaceAll(body, "\x00", "")
	body = htmlCommentRe.ReplaceAllString(body, "")
	// Repeat: nested tricks like <scr<script>ipt> reassemble into a
	// fresh tag once the inner one is removed.
	for {
		cleaned := body
		for _, re := range dangerousElementRes {
			cleaned = re.ReplaceAllString(cleaned, "")
		}
		cleaned = blockTagRe.ReplaceAllString(cleaned, "\n")
		cleaned = htmlTagRe.ReplaceAllString(cleaned, "")
		cleaned = htmlDeclRe.ReplaceAllString(cleaned, "")
		if cleaned == body {
			break
		}
		body = cleaned
	}
	body = unsafeLinkRe.ReplaceAllString(body, "](#")
	// Collapse the blank-line runs block tags may have introduced,
	// keeping at most one empty line between paragraphs.
	for strings.Contains(body, "\n\n\n") {
		body = strings.ReplaceAll(body, "\n\n\n", "\n\n")
	}
	return strings.TrimSpace(body)
}

// chapterTitlePrefixRe matches a leading "{label} N -" display prefix
// for the known chapter labels (Maulana, 2026-12-13; the label itself
// is free choice, stored in chapters.chapter_label): the UI renders
// "{label} {number} - {title}" itself, so the backend stores only the
// title part and a client that sends the full display string can never
// cause a double prefix. The number is optional ("Prolog - Awal").
var chapterTitlePrefixRe = regexp.MustCompile(
	`(?i)^(bab|ch\.?|chapter|episode|part|prolog|epilog)(\s+\d+)?\s*[-–—:]\s*`)

// stripChapterTitlePrefix removes that display prefix from a chapter
// title. A title that is only the prefix becomes empty and fails the
// caller's non-empty validation.
func stripChapterTitlePrefix(title string) string {
	return strings.TrimSpace(chapterTitlePrefixRe.ReplaceAllString(
		strings.TrimSpace(title), ""))
}

// normalizeChapterLabel trims a free-choice chapter label and reports
// whether it is storable: 1-30 chars, no line breaks/control chars.
func normalizeChapterLabel(label string) (string, bool) {
	label = strings.TrimSpace(label)
	if utf8.RuneCountInString(label) < 1 ||
		utf8.RuneCountInString(label) > 30 ||
		strings.ContainsAny(label, "\r\n\t\x00") {
		return "", false
	}
	return label, true
}

// countChapterWords counts prose words: bible tokens count as their
// display name (a bare token counts as nothing) and standalone markdown
// punctuation (##, >, ***) is not a word.
func countChapterWords(body string) int {
	// Boxed templates count their inner text, not the JSON payload.
	lines := strings.Split(body, "\n")
	for i, line := range lines {
		if plain, ok := textBoxPlainText(line); ok {
			lines[i] = plain
		}
	}
	body = strings.Join(lines, "\n")
	body = bibleTokenNamedRe.ReplaceAllString(body, "$1")
	body = bibleTokenBareRe.ReplaceAllString(body, "")
	count := 0
	for _, field := range strings.Fields(body) {
		if markupOnlyRe.MatchString(field) {
			continue
		}
		count++
	}
	return count
}
