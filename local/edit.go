package main

import (
	"bytes"
	"fmt"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"sync"
	"unicode"
	"unicode/utf8"
)

var (
	fileEditLocksMu sync.Mutex
	fileEditLocks   = map[string]*sync.Mutex{}
)

func lockFileForEdit(path string) func() {
	key := path
	if resolved, err := filepath.EvalSymlinks(path); err == nil {
		key = resolved
	}
	fileEditLocksMu.Lock()
	mu := fileEditLocks[key]
	if mu == nil {
		mu = &sync.Mutex{}
		fileEditLocks[key] = mu
	}
	fileEditLocksMu.Unlock()
	mu.Lock()
	return mu.Unlock
}

func normalizeToLF(text string) string {
	return strings.ReplaceAll(strings.ReplaceAll(text, "\r\n", "\n"), "\r", "\n")
}

func detectLineEnding(text string) string {
	crlf := strings.Index(text, "\r\n")
	lf := strings.Index(text, "\n")
	if crlf >= 0 && (lf < 0 || crlf <= lf) {
		return "\r\n"
	}
	return "\n"
}

func restoreLineEndings(text, ending string) string {
	if ending == "\r\n" {
		return strings.ReplaceAll(text, "\n", "\r\n")
	}
	return text
}

func normalizeForFuzzyMatch(text string) string {
	lines := strings.Split(text, "\n")
	for i, line := range lines {
		lines[i] = strings.TrimRightFunc(line, unicode.IsSpace)
	}
	joined := strings.Join(lines, "\n")
	var b strings.Builder
	b.Grow(len(joined))
	for _, r := range joined {
		switch {
		case r == '\u2018' || r == '\u2019' || r == '\u201a' || r == '\u201b':
			b.WriteByte('\'')
		case r == '\u201c' || r == '\u201d' || r == '\u201e' || r == '\u201f':
			b.WriteByte('"')
		case (r >= '\u2010' && r <= '\u2015') || r == '\u2212':
			b.WriteByte('-')
		case r == '\u00a0' || (r >= '\u2002' && r <= '\u200a') || r == '\u202f' || r == '\u205f' || r == '\u3000':
			b.WriteByte(' ')
		default:
			b.WriteRune(r)
		}
	}
	return b.String()
}

func lineSimilarity(a, b string) float64 {
	if a == b {
		return 1.0
	}
	ra := []rune(a)
	rb := []rune(b)
	if len(ra) < 2 || len(rb) < 2 {
		return 0
	}
	type bigram [2]rune
	countsB := make(map[bigram]int, len(rb)-1)
	for i := 0; i < len(rb)-1; i++ {
		countsB[bigram{rb[i], rb[i+1]}]++
	}
	overlap := 0
	for i := 0; i < len(ra)-1; i++ {
		bg := bigram{ra[i], ra[i+1]}
		if countsB[bg] > 0 {
			overlap++
			countsB[bg]--
		}
	}
	return 2.0 * float64(overlap) / float64((len(ra)-1)+(len(rb)-1))
}

func bestMatchLine(content, oldText string) int {
	anchor := ""
	anchorLen := 0
	for _, raw := range strings.Split(oldText, "\n") {
		trimmed := strings.TrimSpace(raw)
		if n := utf8.RuneCountInString(trimmed); n > anchorLen {
			anchor = trimmed
			anchorLen = n
		}
	}
	if anchorLen == 0 {
		return -1
	}
	bestIdx := -1
	bestScore := 0.0
	for i, line := range strings.Split(content, "\n") {
		score := lineSimilarity(anchor, strings.TrimSpace(line))
		if score > bestScore {
			bestScore = score
			bestIdx = i
		}
	}
	if bestScore < 0.4 {
		return -1
	}
	return bestIdx
}

func notFoundEditError(content, oldText, path string, editIndex, total int) string {
	head := fmt.Sprintf("Could not find edits[%d] in %s.", editIndex, path)
	if total == 1 {
		head = fmt.Sprintf("Could not find the exact text in %s.", path)
	}
	center := bestMatchLine(content, oldText)
	if center < 0 {
		return head + " The old text must match exactly including all whitespace and newlines; no file changed."
	}
	lines := strings.Split(content, "\n")
	start := center - 2
	if start < 0 {
		start = 0
	}
	end := center + 3
	if end > len(lines) {
		end = len(lines)
	}
	var excerpt strings.Builder
	for i := start; i < end; i++ {
		marker := ' '
		if i == center {
			marker = '>'
		}
		clipped := lines[i]
		if runes := []rune(clipped); len(runes) > 160 {
			clipped = string(runes[:160])
		}
		fmt.Fprintf(&excerpt, "\n%c %d | %s", marker, i+1, clipped)
	}
	return fmt.Sprintf("%s Closest existing match is line %d (marked >):%s\nUse the real content above to fix oldText and retry once; do not re-read the whole file.", head, center+1, excerpt.String())
}

func duplicateEditError(path string, editIndex, total int, lines []int) string {
	parts := make([]string, len(lines))
	for i, n := range lines {
		parts[i] = fmt.Sprintf("%d", n)
	}
	list := strings.Join(parts, ", ")
	if total == 1 {
		return fmt.Sprintf("Found %d occurrences of the text in %s (starting at lines: %s). The text must be unique; no file changed. Please provide more context to make it unique.", len(lines), path, list)
	}
	return fmt.Sprintf("Found %d occurrences of edits[%d] in %s (starting at lines: %s). Each oldText must be unique; no file changed. Please provide more context to make it unique.", len(lines), editIndex, path, list)
}

func splitLinesWithEndings(content string) []string {
	var lines []string
	start := 0
	for i := 0; i < len(content); i++ {
		if content[i] == '\n' {
			lines = append(lines, content[start:i+1])
			start = i + 1
		}
	}
	if start < len(content) {
		lines = append(lines, content[start:])
	}
	return lines
}

type lineSpan struct{ lo, hi int }

func computeLineSpans(content string) []lineSpan {
	lines := splitLinesWithEndings(content)
	spans := make([]lineSpan, len(lines))
	offset := 0
	for i, line := range lines {
		spans[i] = lineSpan{offset, offset + len(line)}
		offset += len(line)
	}
	return spans
}

func findAllOccurrences(haystack, needle string) []int {
	if needle == "" {
		return nil
	}
	var out []int
	from := 0
	for from <= len(haystack)-len(needle) {
		at := strings.Index(haystack[from:], needle)
		if at < 0 {
			break
		}
		pos := from + at
		out = append(out, pos)
		from = pos + 1
	}
	return out
}

type editReplacement struct {
	editIndex   int
	matchIndex  int
	matchLength int
	newText     string
}

func applyEditReplacements(content string, reps []editReplacement, offset int) string {
	result := content
	for i := len(reps) - 1; i >= 0; i-- {
		r := reps[i]
		start := r.matchIndex - offset
		result = result[:start] + r.newText + result[start+r.matchLength:]
	}
	return result
}

func applyEditReplacementsPreservingUnchanged(original, base string, reps []editReplacement) (string, error) {
	origLines := splitLinesWithEndings(original)
	spans := computeLineSpans(base)
	if len(origLines) != len(spans) {
		return "", fmt.Errorf("cannot preserve unchanged lines because base line count changed")
	}
	type lineGroup struct {
		startLine, endLine int
		items              []editReplacement
	}
	var groups []lineGroup
	for _, r := range reps {
		start := r.matchIndex
		end := start + r.matchLength
		startLine := -1
		for idx, sp := range spans {
			if start >= sp.lo && start < sp.hi {
				startLine = idx
				break
			}
		}
		if startLine < 0 {
			return "", fmt.Errorf("replacement range outside base content")
		}
		endLine := startLine
		for endLine < len(spans) && spans[endLine].hi < end {
			endLine++
		}
		if endLine >= len(spans) {
			return "", fmt.Errorf("replacement range outside base content")
		}
		endLine++
		if len(groups) > 0 && startLine < groups[len(groups)-1].endLine {
			last := &groups[len(groups)-1]
			if endLine > last.endLine {
				last.endLine = endLine
			}
			last.items = append(last.items, r)
		} else {
			groups = append(groups, lineGroup{startLine: startLine, endLine: endLine, items: []editReplacement{r}})
		}
	}
	var out strings.Builder
	origIdx := 0
	for _, g := range groups {
		for i := origIdx; i < g.startLine; i++ {
			out.WriteString(origLines[i])
		}
		startOffset := spans[g.startLine].lo
		endOffset := spans[g.endLine-1].hi
		out.WriteString(applyEditReplacements(base[startOffset:endOffset], g.items, startOffset))
		origIdx = g.endLine
	}
	for i := origIdx; i < len(origLines); i++ {
		out.WriteString(origLines[i])
	}
	return out.String(), nil
}

func generateDisplayDiff(oldText, newText string, contextLines int) (string, int) {
	oldLines := strings.Split(oldText, "\n")
	newLines := strings.Split(newText, "\n")
	maxLine := len(oldLines)
	if len(newLines) > maxLine {
		maxLine = len(newLines)
	}
	if maxLine < 1 {
		maxLine = 1
	}
	width := len(fmt.Sprintf("%d", maxLine))

	minLen := len(oldLines)
	if len(newLines) < minLen {
		minLen = len(newLines)
	}
	prefix := 0
	for prefix < minLen && oldLines[prefix] == newLines[prefix] {
		prefix++
	}
	suffix := 0
	for suffix < minLen-prefix && oldLines[len(oldLines)-1-suffix] == newLines[len(newLines)-1-suffix] {
		suffix++
	}

	type diffOp struct {
		tag     byte
		oldLine int
		newLine int
		text    string
	}
	ops := make([]diffOp, 0, len(oldLines)+len(newLines))
	for i := 0; i < prefix; i++ {
		ops = append(ops, diffOp{tag: '=', oldLine: i + 1, newLine: i + 1, text: oldLines[i]})
	}
	midOld := oldLines[prefix : len(oldLines)-suffix]
	midNew := newLines[prefix : len(newLines)-suffix]
	m, n := len(midOld), len(midNew)
	if m*n <= 250000 {
		dp := make([]int32, (m+1)*(n+1))
		for i := m - 1; i >= 0; i-- {
			for j := n - 1; j >= 0; j-- {
				if midOld[i] == midNew[j] {
					dp[i*(n+1)+j] = dp[(i+1)*(n+1)+(j+1)] + 1
				} else if dp[(i+1)*(n+1)+j] >= dp[i*(n+1)+(j+1)] {
					dp[i*(n+1)+j] = dp[(i+1)*(n+1)+j]
				} else {
					dp[i*(n+1)+j] = dp[i*(n+1)+(j+1)]
				}
			}
		}
		i, j := 0, 0
		for i < m && j < n {
			if midOld[i] == midNew[j] {
				ops = append(ops, diffOp{tag: '=', oldLine: prefix + i + 1, newLine: prefix + j + 1, text: midOld[i]})
				i++
				j++
			} else if dp[(i+1)*(n+1)+j] >= dp[i*(n+1)+(j+1)] {
				ops = append(ops, diffOp{tag: '-', oldLine: prefix + i + 1, text: midOld[i]})
				i++
			} else {
				ops = append(ops, diffOp{tag: '+', newLine: prefix + j + 1, text: midNew[j]})
				j++
			}
		}
		for ; i < m; i++ {
			ops = append(ops, diffOp{tag: '-', oldLine: prefix + i + 1, text: midOld[i]})
		}
		for ; j < n; j++ {
			ops = append(ops, diffOp{tag: '+', newLine: prefix + j + 1, text: midNew[j]})
		}
	} else {
		for i := 0; i < m; i++ {
			ops = append(ops, diffOp{tag: '-', oldLine: prefix + i + 1, text: midOld[i]})
		}
		for j := 0; j < n; j++ {
			ops = append(ops, diffOp{tag: '+', newLine: prefix + j + 1, text: midNew[j]})
		}
	}
	for i := 0; i < suffix; i++ {
		oi := len(oldLines) - suffix + i
		ni := len(newLines) - suffix + i
		ops = append(ops, diffOp{tag: '=', oldLine: oi + 1, newLine: ni + 1, text: oldLines[oi]})
	}

	changed := make([]int, 0)
	firstChanged := 1
	foundFirst := false
	for i, op := range ops {
		if op.tag != '=' {
			changed = append(changed, i)
			if !foundFirst {
				if op.newLine > 0 {
					firstChanged = op.newLine
				} else if op.oldLine > 0 {
					firstChanged = op.oldLine
				}
				foundFirst = true
			}
		}
	}
	var out []string
	skipped := false
	ptr := 0
	for i, op := range ops {
		for ptr < len(changed) && changed[ptr] < i-contextLines {
			ptr++
		}
		visible := op.tag != '='
		if !visible && ptr < len(changed) {
			d := changed[ptr] - i
			if d < 0 {
				d = -d
			}
			visible = d <= contextLines
		}
		if !visible {
			skipped = true
			continue
		}
		if skipped {
			out = append(out, fmt.Sprintf(" %s ...", strings.Repeat(" ", width)))
			skipped = false
		}
		switch op.tag {
		case '-':
			out = append(out, fmt.Sprintf("-%*d %s", width, op.oldLine, op.text))
		case '+':
			out = append(out, fmt.Sprintf("+%*d %s", width, op.newLine, op.text))
		default:
			lineNo := op.newLine
			if lineNo == 0 {
				lineNo = op.oldLine
			}
			out = append(out, fmt.Sprintf(" %*d %s", width, lineNo, op.text))
		}
	}
	if skipped {
		out = append(out, fmt.Sprintf(" %s ...", strings.Repeat(" ", width)))
	}
	joined := strings.Join(out, "\n")
	if len(joined) > 24000 {
		joined = joined[:24000] + "\n...[diff truncated]"
	}
	return joined, firstChanged
}

func editFile(path string, edits []fileEdit) map[string]any {
	if len(edits) == 0 {
		return failure("edits required")
	}
	unlock := lockFileForEdit(path)
	defer unlock()

	st, err := os.Lstat(path)
	if err != nil {
		return failure(err.Error())
	}
	if !st.Mode().IsRegular() || st.Size() > 32<<20 {
		return failure("Regular text file required, max32MiB")
	}
	b, err := os.ReadFile(path)
	if err != nil {
		return failure(err.Error())
	}
	if !utf8.Valid(b) || bytes.ContainsRune(b, 0) {
		return failure("Not a UTF-8 text file")
	}
	raw := string(b)
	bom := ""
	body := raw
	if strings.HasPrefix(raw, "\ufeff") {
		bom = "\ufeff"
		body = raw[len("\ufeff"):]
	}
	ending := detectLineEnding(body)
	normalized := normalizeToLF(body)

	normEdits := make([]fileEdit, len(edits))
	for i, e := range edits {
		if e.OldText == "" {
			if len(edits) == 1 {
				return failure(fmt.Sprintf("oldText must not be empty in %s.", path))
			}
			return failure(fmt.Sprintf("edits[%d].oldText must not be empty in %s.", i, path))
		}
		normEdits[i] = fileEdit{
			OldText: normalizeToLF(e.OldText),
			NewText: normalizeToLF(e.NewText),
		}
	}

	var fuzzyContent string
	fuzzyComputed := false
	getFuzzy := func() string {
		if !fuzzyComputed {
			fuzzyContent = normalizeForFuzzyMatch(normalized)
			fuzzyComputed = true
		}
		return fuzzyContent
	}

	usedFuzzy := false
	for _, e := range normEdits {
		if !strings.Contains(normalized, e.OldText) && strings.Contains(getFuzzy(), normalizeForFuzzyMatch(e.OldText)) {
			usedFuzzy = true
			break
		}
	}
	base := normalized
	if usedFuzzy {
		base = getFuzzy()
	}
	spans := computeLineSpans(base)

	reps := make([]editReplacement, 0, len(normEdits))
	changes := make([]map[string]any, 0, len(normEdits))
	for i, e := range normEdits {
		needle := e.OldText
		if usedFuzzy {
			needle = normalizeForFuzzyMatch(e.OldText)
		}
		positions := findAllOccurrences(base, needle)
		if len(positions) == 0 {
			return failure(notFoundEditError(normalized, e.OldText, path, i, len(normEdits)))
		}
		if len(positions) > 1 {
			hitLines := make([]int, len(positions))
			for idx, pos := range positions {
				lineNo := 1
				for li, sp := range spans {
					if pos >= sp.lo && pos < sp.hi {
						lineNo = li + 1
						break
					}
				}
				hitLines[idx] = lineNo
			}
			return failure(duplicateEditError(path, i, len(normEdits), hitLines))
		}
		start := positions[0]
		lineNo := 1
		for li, sp := range spans {
			if start >= sp.lo && start < sp.hi {
				lineNo = li + 1
				break
			}
		}
		changes = append(changes, map[string]any{
			"line":    lineNo,
			"oldText": edits[i].OldText,
			"newText": edits[i].NewText,
		})
		reps = append(reps, editReplacement{
			editIndex:   i,
			matchIndex:  start,
			matchLength: len(needle),
			newText:     e.NewText,
		})
	}

	sort.Slice(reps, func(i, j int) bool { return reps[i].matchIndex < reps[j].matchIndex })
	for i := 1; i < len(reps); i++ {
		if reps[i-1].matchIndex+reps[i-1].matchLength > reps[i].matchIndex {
			return failure(fmt.Sprintf("Overlapping edits: edits[%d] and edits[%d] overlap in %s; no file changed. Merge them into one edit or target disjoint regions.", reps[i-1].editIndex, reps[i].editIndex, path))
		}
	}

	var edited string
	if usedFuzzy {
		edited, err = applyEditReplacementsPreservingUnchanged(normalized, base, reps)
		if err != nil {
			return failure(err.Error())
		}
	} else {
		edited = applyEditReplacements(base, reps, 0)
	}
	if edited == normalized {
		return failure(fmt.Sprintf("No changes made to %s. The replacement produced identical content.", path))
	}

	finalValue := bom + restoreLineEndings(edited, ending)
	if len(finalValue) > 32<<20 {
		return failure("Edited file exceeds32MiB")
	}
	if err = writeAtomic(path, []byte(finalValue)); err != nil {
		return failure(err.Error())
	}
	diff, firstChanged := generateDisplayDiff(normalized, edited, 4)
	res := map[string]any{
		"path":             path,
		"bytes":            len(finalValue),
		"message":          fmt.Sprintf("Successfully replaced %d block(s) in %s.", len(edits), path),
		"diff":             diff,
		"firstChangedLine": firstChanged,
		"changes":          changes,
	}
	if usedFuzzy {
		res["fuzzyMatched"] = true
	}
	return res
}
