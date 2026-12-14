package app

import (
	"strings"
	"testing"
)

func TestChapterBodyEmptied(t *testing.T) {
	long := strings.Repeat("isi bab yang panjang ", 20)
	cases := []struct {
		name string
		old  string
		new  string
		want bool
	}{
		{"blanked", long, "", true},
		{"whitespace only", long, "  \n ", true},
		{"stub", long, "dihapus", true},
		{"typo fix", long, long + "sunting", false},
		{"rewrite similar length", long, strings.Repeat("bab ditulis ulang ", 20), false},
		{"was already empty", "", "isi baru", false},
		{"half trimmed is an edit", long, long[:len(long)/2], false},
	}
	for _, c := range cases {
		if got := chapterBodyEmptied(c.old, c.new); got != c.want {
			t.Errorf("%s: chapterBodyEmptied = %v, want %v", c.name, got, c.want)
		}
	}
}
