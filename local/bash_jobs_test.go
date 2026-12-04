package main

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"runtime"
	"strconv"
	"strings"
	"testing"
	"time"
	"unicode/utf8"
)

func TestRunCommandYieldPollAndKill(t *testing.T) {
	if runtime.GOOS == "windows" {
		t.Skip("uses POSIX sleep")
	}
	dir := t.TempDir()
	started := time.Now()
	result := runCommandYield(context.Background(), execReq{
		Cwd:       dir,
		Command:   "sleep 3; echo done",
		Timeout:   20,
		YieldSecs: 1,
		JobID:     "job-yield",
	})
	if result["running"] != true {
		t.Fatalf("expected background yield, got %#v", result)
	}
	if time.Since(started) > 2*time.Second {
		t.Fatalf("yield took too long: %s", time.Since(started))
	}
	if result["jobId"] != "job-yield" {
		t.Fatalf("job id: %#v", result["jobId"])
	}
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	polled := pollBashJob(execPollReq{JobID: "job-yield", Wait: 4}, ctx)
	if polled["error"] != "" && polled["error"] != nil {
		t.Fatalf("poll error: %#v", polled)
	}
	if polled["running"] == true {
		t.Fatalf("expected finished poll, got %#v", polled)
	}
	if out, _ := polled["output"].(string); out != "done\n" && out != "done" {
		t.Fatalf("output: %#v", polled["output"])
	}
}

func TestRunCommandYieldDetachKeepsProcessAndKillStopsIt(t *testing.T) {
	if runtime.GOOS == "windows" {
		t.Skip("uses POSIX sleep")
	}
	dir := t.TempDir()
	marker := filepath.Join(dir, "survived")
	result := runCommandYield(context.Background(), execReq{
		Cwd:       dir,
		Command:   "sleep 8; echo survived > " + marker,
		Timeout:   20,
		YieldSecs: 1,
		JobID:     "job-kill",
		Detach:    true,
	})
	if result["running"] != true {
		t.Fatalf("expected yield, got %#v", result)
	}
	killed := killBashJob("job-kill")
	if killed["error"] != nil && killed["error"] != "" && killed["running"] == true {
		t.Fatalf("kill did not stop the job: %#v", killed)
	}
	time.Sleep(200 * time.Millisecond)
	if _, err := os.Stat(marker); err == nil {
		t.Fatal("kill must stop the process before it writes the marker")
	}
}

func TestRunCommandWithoutYieldStillBlocksUntilDone(t *testing.T) {
	if runtime.GOOS == "windows" {
		t.Skip("uses POSIX sleep")
	}
	dir := t.TempDir()
	started := time.Now()
	result := runCommand(context.Background(), execReq{
		Cwd:     dir,
		Command: "sleep 1; echo ok",
		Timeout: 5,
	})
	if time.Since(started) < 900*time.Millisecond {
		t.Fatalf("old clients should block until the command finishes: %#v", result)
	}
	if result["running"] == true {
		t.Fatalf("old protocol should not background: %#v", result)
	}
	if result["exitCode"] != 0 {
		t.Fatalf("exit: %#v", result)
	}
}

func crossPlatformSleepCommand(secs int, afterPrint string) string {
	if runtime.GOOS == "windows" {
		if afterPrint == "" {
			return "Start-Sleep -Seconds " + strconv.Itoa(secs)
		}
		return "Start-Sleep -Seconds " + strconv.Itoa(secs) + "; Write-Output '" + afterPrint + "'"
	}
	if afterPrint == "" {
		return "sleep " + strconv.Itoa(secs)
	}
	return "sleep " + strconv.Itoa(secs) + "; printf '" + afterPrint + "\\n'"
}

func TestLimitedOutputHeadTailUTF8Boundary(t *testing.T) {
	// 1. Under limit: exact preservation without truncation.
	small := &limitedOutput{headLimit: 32, tailLimit: 64}
	input := "头部中文-hello-尾部中文"
	if n, err := small.Write([]byte(input)); err != nil || n != len(input) {
		t.Fatalf("write failed: n=%d err=%v", n, err)
	}
	if snap, trunc := small.Snapshot(); trunc || snap != input {
		t.Fatalf("unexpected under-limit snapshot: trunc=%v snap=%q", trunc, snap)
	}

	// 1b. Exact-fit writes (single write of head+tail AND head followed by exact tail) must NOT mark truncated.
	exactOne := &limitedOutput{headLimit: 16, tailLimit: 32}
	exactPayload := strings.Repeat("a", 16) + strings.Repeat("b", 32)
	_, _ = exactOne.Write([]byte(exactPayload))
	if snap, trunc := exactOne.Snapshot(); trunc || exactOne.Dropped() != 0 || snap != exactPayload {
		t.Fatalf("exact-fit single write falsely truncated: trunc=%v dropped=%d snap=%q", trunc, exactOne.Dropped(), snap)
	}
	exactTwo := &limitedOutput{headLimit: 16, tailLimit: 32}
	_, _ = exactTwo.Write([]byte(strings.Repeat("a", 16)))
	_, _ = exactTwo.Write([]byte(strings.Repeat("b", 32)))
	if snap, trunc := exactTwo.Snapshot(); trunc || exactTwo.Dropped() != 0 || snap != exactPayload {
		t.Fatalf("exact-fit two-step write falsely truncated: trunc=%v dropped=%d snap=%q", trunc, exactTwo.Dropped(), snap)
	}
	_, _ = exactTwo.Write([]byte("Z"))
	if snap, trunc := exactTwo.Snapshot(); !trunc || exactTwo.Dropped() != 1 || !strings.HasSuffix(snap, "Z") {
		t.Fatalf("overflow after exact-fit failed: trunc=%v dropped=%d snap=%q", trunc, exactTwo.Dropped(), snap)
	}

	// 2. Small Head+Tail overflow with 3-byte UTF-8 runes split across head/tail cut points.
	ring := &limitedOutput{headLimit: 20, tailLimit: 80}
	_, _ = ring.Write([]byte("HEAD:"))
	for i := 0; i < 60; i++ {
		_, _ = ring.Write([]byte("中文测试"))
	}
	_, _ = ring.Write([]byte("TAIL_FINAL_ERR"))
	snap, trunc := ring.Snapshot()
	if !trunc {
		t.Fatal("expected truncation")
	}
	if !utf8.ValidString(snap) {
		t.Fatalf("snapshot is not valid UTF-8: %q", snap)
	}
	if len(snap) > 100 {
		t.Fatalf("snapshot exceeded head+tail budget: len=%d", len(snap))
	}
	if !strings.HasPrefix(snap, "HEAD:") {
		t.Fatalf("head prefix lost: %q", snap)
	}
	if !strings.HasSuffix(snap, "TAIL_FINAL_ERR") {
		t.Fatalf("tail error lost: %q", snap)
	}
	if !strings.Contains(snap, "[truncated ") {
		t.Fatalf("missing truncation marker: %q", snap)
	}

	// 3. Default 2 MiB buffer (256 KiB head + 1.75 MiB tail) with large single write and UTF-8 runes.
	full := &limitedOutput{}
	headSentinel := "HEAD_START_MARKER\n"
	tailSentinel := "\nTAIL_FINAL_ERROR_SUMMARY"
	body := strings.Repeat("中", 1<<20) // 3 MiB of 3-byte runes
	_, _ = full.Write([]byte(headSentinel))
	_, _ = full.Write([]byte(body))
	_, _ = full.Write([]byte(tailSentinel))
	snap, trunc = full.Snapshot()
	if !trunc {
		t.Fatal("expected 3 MiB write to truncate")
	}
	if len(snap) > maxOutput {
		t.Fatalf("snapshot exceeded 2 MiB maxOutput: %d > %d", len(snap), maxOutput)
	}
	if !utf8.ValidString(snap) {
		t.Fatal("2 MiB snapshot broke UTF-8 boundary")
	}
	if !strings.HasPrefix(snap, headSentinel) {
		t.Fatal("2 MiB snapshot lost head marker")
	}
	if !strings.HasSuffix(snap, tailSentinel) {
		t.Fatal("2 MiB snapshot lost final tail summary")
	}
}

func TestBashJobIdempotentPollAndAckAndGC(t *testing.T) {
	store := newBashJobStore()
	dir := t.TempDir()
	res := store.runCommand(context.Background(), execReq{
		Cwd:        dir,
		Command:    crossPlatformSleepCommand(1, "done-payload"),
		Timeout:    20,
		Background: true,
		YieldMs:    150,
		JobID:      "job-idempotent",
	})
	if res["running"] != true || res["jobId"] != "job-idempotent" {
		t.Fatalf("expected immediate background yield, got %#v", res)
	}

	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	first := store.poll(execPollReq{JobID: "job-idempotent", Wait: 8}, ctx)
	if first["running"] != false || first["exitCode"] != 0 || !strings.Contains(first["output"].(string), "done-payload") {
		t.Fatalf("unexpected first finished poll: %#v", first)
	}

	// Second poll MUST be idempotent and return the same finished result without deleting.
	second := store.poll(execPollReq{JobID: "job-idempotent", Wait: 1}, ctx)
	if second["running"] != false || second["exitCode"] != 0 || second["output"] != first["output"] {
		t.Fatalf("second poll was not idempotent: first=%#v second=%#v", first, second)
	}
	if store.count() != 1 {
		t.Fatalf("job should remain retained until exec_ack, count=%d", store.count())
	}

	// exec_ack removes the finished job; second ack is idempotent.
	acked := store.ack("job-idempotent")
	if acked["ok"] != true || acked["removed"] != true {
		t.Fatalf("exec_ack failed: %#v", acked)
	}
	if store.count() != 0 {
		t.Fatalf("expected store empty after ack, count=%d", store.count())
	}
	ackedAgain := store.ack("job-idempotent")
	if ackedAgain["ok"] != true || ackedAgain["removed"] != false {
		t.Fatalf("second exec_ack should be idempotent: %#v", ackedAgain)
	}
	afterAck := store.poll(execPollReq{JobID: "job-idempotent", Wait: 1}, ctx)
	if afterAck["error"] == nil || afterAck["error"] == "" {
		t.Fatalf("expected not-found error after ack, got %#v", afterAck)
	}

	// Post-exit safety GC TTL cleans up unacked jobs after TTL without harming earlier polls.
	gcStore := newBashJobStore()
	gcStore.postExitTTL = 150 * time.Millisecond
	resGC := gcStore.runCommand(context.Background(), execReq{
		Cwd:        dir,
		Command:    crossPlatformSleepCommand(1, "gc-payload"),
		Timeout:    20,
		Background: true,
		YieldMs:    100,
		JobID:      "job-gc",
	})
	if resGC["running"] != true {
		t.Fatalf("expected yield for GC test, got %#v", resGC)
	}
	doneGC := gcStore.poll(execPollReq{JobID: "job-gc", Wait: 8}, ctx)
	if doneGC["running"] != false || doneGC["exitCode"] != 0 {
		t.Fatalf("expected finished GC job, got %#v", doneGC)
	}
	deadline := time.Now().Add(2 * time.Second)
	for gcStore.count() != 0 && time.Now().Before(deadline) {
		time.Sleep(20 * time.Millisecond)
	}
	if gcStore.count() != 0 {
		t.Fatalf("post-exit GC TTL did not clean up unacked job")
	}
}

func TestBashJobExecKillAlreadyGoneAndRunningAckRejected(t *testing.T) {
	store := newBashJobStore()
	gone := store.kill("nonexistent-job-id")
	if gone["running"] != false || gone["exitCode"] != -1 || gone["alreadyGone"] != true || gone["output"] != "" || gone["truncated"] != false || gone["error"] != "" {
		t.Fatalf("unexpected alreadyGone kill response: %#v", gone)
	}

	// Verify wire dispatch via executeWithStore too.
	args, _ := json.Marshal(map[string]any{"jobId": "missing-wire-id"})
	wireGone := executeWithStore(context.Background(), job{Op: "exec_kill", Args: args}, store)
	if wireGone["alreadyGone"] != true || wireGone["running"] != false || wireGone["exitCode"] != -1 {
		t.Fatalf("unexpected wire alreadyGone response: %#v", wireGone)
	}

	// Running job rejects exec_ack and stops cleanly on exec_kill.
	dir := t.TempDir()
	res := store.runCommand(context.Background(), execReq{
		Cwd:        dir,
		Command:    crossPlatformSleepCommand(15, ""),
		Timeout:    30,
		Background: true,
		YieldMs:    100,
		JobID:      "job-running-ack",
	})
	if res["running"] != true {
		t.Fatalf("expected running job, got %#v", res)
	}
	ackRunning := store.ack("job-running-ack")
	if ackRunning["ok"] != false || ackRunning["running"] != true {
		t.Fatalf("exec_ack must not delete a still-running job: %#v", ackRunning)
	}
	killed := store.kill("job-running-ack")
	if killed["running"] != false || killed["exitCode"] != -1 {
		t.Fatalf("expected killed job result, got %#v", killed)
	}
	if store.count() != 0 {
		t.Fatalf("killed job was not removed: count=%d", store.count())
	}
}

func TestBashJobExecYieldNowInFlightAndEarlyTombstone(t *testing.T) {
	dir := t.TempDir()

	t.Run("in_flight", func(t *testing.T) {
		store := newBashJobStore()
		doneCh := make(chan map[string]any, 1)
		started := time.Now()
		go func() {
			doneCh <- store.runCommand(context.Background(), execReq{
				Cwd:       dir,
				Command:   crossPlatformSleepCommand(15, ""),
				Timeout:   30,
				YieldSecs: 15,
				JobID:     "job-yield-inflight",
			})
		}()
		time.Sleep(250 * time.Millisecond)
		if !store.yieldNow("job-yield-inflight", 100) {
			t.Fatal("expected yieldNow to apply to in-flight job")
		}
		res := <-doneCh
		elapsed := time.Since(started)
		defer store.kill("job-yield-inflight")
		if res["running"] != true || res["jobId"] != "job-yield-inflight" {
			t.Fatalf("expected yielded running job, got %#v", res)
		}
		if elapsed > 4*time.Second {
			t.Fatalf("exec_yield_now did not shrink 15s yield window: took %s", elapsed)
		}
	})

	t.Run("early_tombstone", func(t *testing.T) {
		store := newBashJobStore()
		// Arrives BEFORE exec starts (e.g. SSE Lane 0 overtakes Data Lane).
		if !store.yieldNow("job-yield-early", 120) {
			t.Fatal("expected early yieldNow to record tombstone")
		}
		started := time.Now()
		res := store.runCommand(context.Background(), execReq{
			Cwd:       dir,
			Command:   crossPlatformSleepCommand(15, ""),
			Timeout:   30,
			YieldSecs: 15,
			JobID:     "job-yield-early",
		})
		elapsed := time.Since(started)
		defer store.kill("job-yield-early")
		if res["running"] != true || res["jobId"] != "job-yield-early" {
			t.Fatalf("expected early-tombstone yielded job, got %#v", res)
		}
		if elapsed > 4*time.Second {
			t.Fatalf("early tombstone did not shrink 15s yield window: took %s", elapsed)
		}
	})

	t.Run("tombstone_bounded_ttl", func(t *testing.T) {
		store := newBashJobStore()
		store.earlyHintTTL = 50 * time.Millisecond
		for i := 0; i < earlyYieldMaxSize+50; i++ {
			store.yieldNow("hint-"+strconv.Itoa(i), 100)
		}
		store.mu.Lock()
		n := len(store.earlyYieldHints)
		store.mu.Unlock()
		if n > earlyYieldMaxSize {
			t.Fatalf("earlyYieldHints exceeded cap: %d > %d", n, earlyYieldMaxSize)
		}
		time.Sleep(80 * time.Millisecond)
		store.yieldNow("fresh-hint", 100)
		store.mu.Lock()
		nAfter := len(store.earlyYieldHints)
		store.mu.Unlock()
		if nAfter != 1 {
			t.Fatalf("expired hints were not pruned: %d", nAfter)
		}
	})
}

func TestBashJobRunnerCloseKillsAllJobs(t *testing.T) {
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	runner := newJobRunner(ctx, true)
	dir := t.TempDir()
	res := runner.bash.runCommand(context.Background(), execReq{
		Cwd:        dir,
		Command:    crossPlatformSleepCommand(30, ""),
		Timeout:    45,
		Background: true,
		YieldMs:    100,
		JobID:      "job-runner-close",
	})
	if res["running"] != true {
		t.Fatalf("expected running background job, got %#v", res)
	}
	job := runner.bash.lookup("job-runner-close")
	if job == nil {
		t.Fatal("job not found in runner store")
	}
	started := time.Now()
	runner.close()
	select {
	case <-job.done:
	case <-time.After(3 * time.Second):
		t.Fatal("runner.close() did not terminate background bash job")
	}
	if time.Since(started) > 3*time.Second || runner.bash.count() != 0 {
		t.Fatalf("runner.close() cleanup slow or incomplete: elapsed=%s count=%d", time.Since(started), runner.bash.count())
	}
}

func TestSeenRingBoundedEviction(t *testing.T) {
	small := newSeenRing(3)
	small.Add("a")
	small.Add("b")
	small.Add("c")
	small.Add("b") // duplicate must not evict
	if small.Len() != 3 || !small.Has("a") || !small.Has("b") || !small.Has("c") {
		t.Fatalf("unexpected ring state before wrap: len=%d", small.Len())
	}
	small.Add("d")
	if small.Len() != 3 || small.Has("a") || !small.Has("b") || !small.Has("c") || !small.Has("d") {
		t.Fatalf("expected oldest entry 'a' evicted on wrap")
	}

	ring := newSeenRing(seenRingCapacity)
	const total = 10000
	for i := 0; i < total; i++ {
		ring.Add("id-" + strconv.Itoa(i))
	}
	if ring.Len() != seenRingCapacity {
		t.Fatalf("ring length = %d, want %d", ring.Len(), seenRingCapacity)
	}
	if ring.Has("id-0") || ring.Has("id-"+strconv.Itoa(total-seenRingCapacity-1)) {
		t.Fatal("oldest IDs were not evicted")
	}
	if !ring.Has("id-"+strconv.Itoa(total-seenRingCapacity)) || !ring.Has("id-"+strconv.Itoa(total-1)) {
		t.Fatal("newest IDs were not retained")
	}
}

func TestDirectHelloCapabilitiesWireOpsAndRelaySurvivesReconnect(t *testing.T) {
	if inlineResultLimit >= 1<<20 || inlineResultLimit != (1<<20)-8192 {
		t.Fatalf("inlineResultLimit = %d, want %d", inlineResultLimit, (1<<20)-8192)
	}

	clientID, token := strings.Repeat("c", 32), strings.Repeat("t", 43)
	hellos := make(chan map[string]any, 4)
	accepted := make(chan *channelPeer, 4)
	results := make(chan map[string]any, 16)
	socket := newChannelServer(func(peer *channelPeer, r *http.Request) {
		msg, ok := peer.poll()
		if !ok {
			return
		}
		var hello map[string]any
		if json.Unmarshal(msg.raw, &hello) != nil || hello["type"] != "hello" {
			return
		}
		hellos <- hello
		_ = peer.send(map[string]any{"type": "ready", "userId": "alice", "clientId": clientID, "resume": true})
		accepted <- peer
		for {
			msg, ok := peer.poll()
			if !ok {
				return
			}
			var val map[string]any
			if json.Unmarshal(msg.raw, &val) != nil {
				return
			}
			if val["type"] == "ping" {
				_ = peer.send(map[string]string{"type": "pong"})
			} else {
				results <- val
			}
		}
	})
	backend := httptest.NewServer(socket)
	defer backend.Close()

	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	agent := &Agent{
		pinnedOrigin: backend.URL,
		config:       Config{ClientID: clientID, TrustedOrigins: []string{backend.URL}},
		connections:  make(map[*Conn]struct{}),
		context:      ctx,
	}
	conn := agent.startConnection(ServerCredential{Origin: backend.URL, UserID: "alice"}, token)
	if conn == nil {
		t.Fatal("failed to start connection")
	}

	// Replace relay callback with a spy capturing the passed context.
	relayCtxCh := make(chan context.Context, 1)
	conn.jobs.mu.Lock()
	conn.jobs.relay = func(rctx context.Context, _ job) {
		relayCtxCh <- rctx
	}
	conn.jobs.mu.Unlock()

	hello := receive(t, hellos)
	if hello["backgroundBash"] != true || hello["bashIdempotentPoll"] != true || hello["adaptiveYield"] != true {
		t.Fatalf("hello missing expected capability flags: %#v", hello)
	}
	peer := receive(t, accepted)

	// Verify relay receives runner.ctx and survives a transient SSE disconnect.
	if err := peer.send(map[string]any{"type": "relay", "id": "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa"}); err != nil {
		t.Fatal(err)
	}
	relayCtx := receive(t, relayCtxCh)
	peer.stop()
	peer = receive(t, accepted)
	_ = receive(t, hellos)
	if relayCtx.Err() != nil {
		t.Fatalf("relay context was cancelled by transient SSE reconnect: %v", relayCtx.Err())
	}

	// Exercise exec -> exec_yield_now -> exec_poll (x2 idempotent) -> exec_ack -> exec_kill(alreadyGone).
	dir := t.TempDir()
	execID := "10000000-0000-0000-0000-000000000001"
	yieldID := "10000000-0000-0000-0000-000000000002"
	poll1ID := "10000000-0000-0000-0000-000000000003"
	poll2ID := "10000000-0000-0000-0000-000000000004"
	ackID := "10000000-0000-0000-0000-000000000005"
	killID := "10000000-0000-0000-0000-000000000006"

	_ = peer.send(map[string]any{"id": execID, "op": "exec", "args": map[string]any{
		"cwd": dir, "command": crossPlatformSleepCommand(1, "wire-ok"), "timeout": 20, "yieldSecs": 15, "jobId": "wire-job-1",
	}})
	_ = peer.send(map[string]any{"id": yieldID, "op": "exec_yield_now", "args": map[string]any{
		"jobId": "wire-job-1", "graceMs": 100,
	}})

	got := map[string]map[string]any{}
	for len(got) < 2 {
		r := receive(t, results)
		id, _ := r["id"].(string)
		got[id] = r["result"].(map[string]any)
		_ = peer.send(map[string]string{"type": "ack", "id": id})
	}
	if got[execID]["running"] != true || got[execID]["jobId"] != "wire-job-1" {
		t.Fatalf("expected exec to yield quickly via exec_yield_now, got %#v", got[execID])
	}
	if got[yieldID]["ok"] != true {
		t.Fatalf("unexpected exec_yield_now result: %#v", got[yieldID])
	}

	_ = peer.send(map[string]any{"id": poll1ID, "op": "exec_poll", "args": map[string]any{"jobId": "wire-job-1", "wait": 10}})
	p1 := receive(t, results)["result"].(map[string]any)
	_ = peer.send(map[string]string{"type": "ack", "id": poll1ID})
	if p1["running"] != false || p1["exitCode"] != float64(0) || !strings.Contains(p1["output"].(string), "wire-ok") {
		t.Fatalf("unexpected poll1 result: %#v", p1)
	}

	_ = peer.send(map[string]any{"id": poll2ID, "op": "exec_poll", "args": map[string]any{"jobId": "wire-job-1", "wait": 0}})
	p2 := receive(t, results)["result"].(map[string]any)
	_ = peer.send(map[string]string{"type": "ack", "id": poll2ID})
	if p2["running"] != false || p2["output"] != p1["output"] {
		t.Fatalf("second wire poll was not idempotent: %#v", p2)
	}

	_ = peer.send(map[string]any{"id": ackID, "op": "exec_ack", "args": map[string]any{"jobId": "wire-job-1"}})
	ackRes := receive(t, results)["result"].(map[string]any)
	_ = peer.send(map[string]string{"type": "ack", "id": ackID})
	if ackRes["ok"] != true || ackRes["removed"] != true {
		t.Fatalf("unexpected exec_ack result: %#v", ackRes)
	}

	_ = peer.send(map[string]any{"id": killID, "op": "exec_kill", "args": map[string]any{"jobId": "wire-job-1"}})
	killRes := receive(t, results)["result"].(map[string]any)
	if killRes["alreadyGone"] != true || killRes["running"] != false || killRes["exitCode"] != float64(-1) {
		t.Fatalf("expected alreadyGone after ack, got %#v", killRes)
	}

	cancel()
	select {
	case <-relayCtx.Done():
	case <-time.After(2 * time.Second):
		t.Fatal("relay context did not cancel on permanent shutdown")
	}
}

func TestDirectControlOpsBypassDataCap(t *testing.T) {
	accepted := make(chan *channelPeer, 1)
	results := make(chan map[string]any, 8)
	server := httptest.NewServer(newChannelServer(func(peer *channelPeer, r *http.Request) {
		accepted <- peer
		for {
			msg, ok := peer.poll()
			if !ok {
				return
			}
			var val map[string]any
			if json.Unmarshal(msg.raw, &val) == nil && val["type"] == "result" {
				results <- val
			}
		}
	}))
	defer server.Close()

	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	conn, _, err := Dial(server.URL, nil)
	if err != nil {
		t.Fatal(err)
	}
	defer conn.Close()

	runner := newJobRunner(ctx, true)
	defer runner.close()

	doneRun := make(chan struct{})
	go func() {
		defer close(doneRun)
		runner.run(conn, nil, nil)
	}()
	peer := receive(t, accepted)
	deadline := time.Now().Add(2 * time.Second)
	for {
		runner.mu.Lock()
		ready := runner.conn == conn
		runner.mu.Unlock()
		if ready {
			break
		}
		if time.Now().After(deadline) {
			t.Fatal("runner did not attach conn")
		}
		time.Sleep(5 * time.Millisecond)
	}

	// Simulate 16 active data ops occupying every data slot.
	runner.mu.Lock()
	runner.runningData = maxRunningDataOps
	runner.running = maxRunningDataOps
	for i := 0; i < maxRunningDataOps; i++ {
		id := "99999999-0000-0000-0000-" + strconv.Itoa(100000000000+i)
		runner.tasks[id] = &localJob{cancel: func() {}}
	}
	runner.mu.Unlock()

	for _, tc := range []struct {
		id   string
		op   string
		args map[string]any
	}{
		{"80000000-0000-0000-0000-000000000001", "exec_yield_now", map[string]any{"jobId": "ctrl-j1", "graceMs": 100}},
		{"80000000-0000-0000-0000-000000000002", "exec_ack", map[string]any{"jobId": "ctrl-j1"}},
		{"80000000-0000-0000-0000-000000000003", "exec_kill", map[string]any{"jobId": "ctrl-j1"}},
	} {
		if err := peer.send(map[string]any{"id": tc.id, "op": tc.op, "args": tc.args}); err != nil {
			t.Fatal(err)
		}
		got := receive(t, results)
		if got["id"] != tc.id {
			t.Fatalf("op %s returned wrong id: %#v", tc.op, got)
		}
	}

	// Connection must remain alive (runner.run did not exit).
	select {
	case <-doneRun:
		t.Fatal("control ops under full data cap disconnected the runner")
	default:
	}
	conn.Close()
	select {
	case <-doneRun:
	case <-time.After(2 * time.Second):
		t.Fatal("runner did not stop after conn close")
	}
}

func TestEarlyCancelSkipsExecutionAndDoesNotSpawnProcess(t *testing.T) {
	dir := t.TempDir()
	syncMarker := filepath.Join(dir, "sync-marker.txt")
	yieldMarker := filepath.Join(dir, "yield-marker.txt")
	touchCmd := func(p string) string {
		if runtime.GOOS == "windows" {
			return "Set-Content -LiteralPath '" + p + "' 'ran'"
		}
		return "printf ran > '" + p + "'"
	}

	cancelledCtx, cancelNow := context.WithCancel(context.Background())
	cancelNow()

	store := newBashJobStore()
	if res := store.runCommand(cancelledCtx, execReq{Cwd: dir, Command: touchCmd(syncMarker), Timeout: 10}); res["error"] != "Cancelled/timeout" || res["exitCode"] != -1 {
		t.Fatalf("cancelled sync exec should short-circuit: %#v", res)
	}
	if res := store.runCommand(cancelledCtx, execReq{Cwd: dir, Command: touchCmd(yieldMarker), Timeout: 10, Background: true, YieldMs: 100}); res["error"] != "Cancelled/timeout" || res["exitCode"] != -1 {
		t.Fatalf("cancelled yield exec should short-circuit: %#v", res)
	}
	if _, err := os.Stat(syncMarker); err == nil {
		t.Fatal("cancelled sync exec spawned shell")
	}
	if _, err := os.Stat(yieldMarker); err == nil {
		t.Fatal("cancelled yield exec spawned shell")
	}

	// Wire-level early cancel arriving before file write and exec RPCs.
	accepted := make(chan *channelPeer, 1)
	results := make(chan map[string]any, 4)
	server := httptest.NewServer(newChannelServer(func(peer *channelPeer, r *http.Request) {
		accepted <- peer
		for {
			msg, ok := peer.poll()
			if !ok {
				return
			}
			var val map[string]any
			if json.Unmarshal(msg.raw, &val) == nil && val["type"] == "result" {
				results <- val
			}
		}
	}))
	defer server.Close()

	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	conn, _, err := Dial(server.URL, nil)
	if err != nil {
		t.Fatal(err)
	}
	defer conn.Close()

	runner := newJobRunner(ctx, true)
	defer runner.close()
	doneRun := make(chan struct{})
	go func() {
		defer close(doneRun)
		runner.run(conn, nil, nil)
	}()
	peer := receive(t, accepted)

	fileID := "70000000-0000-0000-0000-000000000001"
	execID := "70000000-0000-0000-0000-000000000002"
	execMarker := filepath.Join(dir, "wire-exec-marker.txt")

	// Send cancel BEFORE the RPCs arrive.
	_ = peer.send(map[string]any{"id": fileID, "op": "cancel"})
	_ = peer.send(map[string]any{"id": execID, "op": "cancel"})
	_ = peer.send(map[string]any{"id": fileID, "op": "file", "args": map[string]string{"op": "write", "cwd": dir, "path": "should-not-exist.txt", "content": "bm9wZQ=="}})
	_ = peer.send(map[string]any{"id": execID, "op": "exec", "args": map[string]any{"cwd": dir, "command": touchCmd(execMarker), "timeout": 10}})

	got := map[string]map[string]any{}
	for len(got) < 2 {
		r := receive(t, results)
		got[r["id"].(string)] = r["result"].(map[string]any)
	}
	if got[fileID]["error"] != "Cancelled/timeout" {
		t.Fatalf("early-cancelled file op did not return Cancelled/timeout: %#v", got[fileID])
	}
	if got[execID]["error"] != "Cancelled/timeout" || got[execID]["exitCode"] != float64(-1) {
		t.Fatalf("early-cancelled exec op did not return Cancelled/timeout: %#v", got[execID])
	}
	if _, err := os.Stat(filepath.Join(dir, "should-not-exist.txt")); err == nil {
		t.Fatal("early-cancelled file op still wrote to disk")
	}
	if _, err := os.Stat(execMarker); err == nil {
		t.Fatal("early-cancelled exec op still spawned shell")
	}
	conn.Close()
	<-doneRun
}
