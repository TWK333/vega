//go:build windows

package main

import (
	"bytes"
	"context"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"syscall"
	"testing"
	"time"
	"unicode/utf8"

	"golang.org/x/sys/windows"
)

func TestWindowsCommandsHideConsoleAndKeepCancellation(t *testing.T) {
	cmd := exec.CommandContext(context.Background(), "powershell.exe", "-NoProfile")
	configureCommand(cmd)
	if cmd.SysProcAttr == nil || !cmd.SysProcAttr.HideWindow || cmd.SysProcAttr.CreationFlags&createNoWindow == 0 || cmd.Cancel == nil {
		t.Fatal("local commands must not create a console and must retain process-tree cancellation")
	}
}

func TestWindowsConsoleDetach(t *testing.T) {
	window := syscall.NewLazyDLL("kernel32.dll").NewProc("GetConsoleWindow")
	if os.Getenv("VEGA_TEST_DETACH_CONSOLE") == "1" {
		if handle, _, _ := window.Call(); handle == 0 {
			t.Fatal("test subprocess must start attached to its own console")
		}
		detachConsole()
		if handle, _, _ := window.Call(); handle != 0 {
			t.Fatal("client remained attached to its console")
		}
		return
	}
	before, _, _ := window.Call()
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	child := exec.CommandContext(ctx, os.Args[0], "-test.run=^TestWindowsConsoleDetach$")
	child.Env = append(os.Environ(), "VEGA_TEST_DETACH_CONSOLE=1")
	child.SysProcAttr = &syscall.SysProcAttr{HideWindow: true, CreationFlags: 0x00000010} // CREATE_NEW_CONSOLE
	if output, err := child.CombinedOutput(); err != nil {
		t.Fatalf("console detachment failed: %v\n%s", err, output)
	}
	if after, _, _ := window.Call(); after != before {
		t.Fatal("detaching the client changed the parent terminal")
	}
}

func TestTrayRetainsConnectionStateBeforeReady(t *testing.T) {
	for _, connected := range []bool{false, true, false} {
		setState(connected)
		trayState.Lock()
		got := trayState.connected
		trayState.Unlock()
		if got != connected {
			t.Fatalf("tray lost connection state before initialization: got %v, want %v", got, connected)
		}
		expected := "牵牛星 · 未连接"
		if connected {
			expected = "牵牛星 · 已连接"
		}
		if tooltip := connectionTooltip(got); tooltip != expected {
			t.Fatalf("tray tooltip = %q, want %q", tooltip, expected)
		}
	}
}

func isWindowsProcessAlive(pid uint32) bool {
	if pid == 0 {
		return false
	}
	h, err := windows.OpenProcess(windows.PROCESS_QUERY_LIMITED_INFORMATION, false, pid)
	if err != nil {
		return false
	}
	defer windows.CloseHandle(h)
	var code uint32
	if err := windows.GetExitCodeProcess(h, &code); err != nil {
		return false
	}
	const stillActive = 259
	return code == stillActive
}

func TestWindowsJobObjectKillsGrandchildTreeOnCancelAndKill(t *testing.T) {
	runCase := func(t *testing.T, useBackgroundKill bool) {
		dir := t.TempDir()
		pidFile := filepath.Join(dir, "grandchild.pid")
		// Spawn powershell.exe -> cmd.exe -> grandchild powershell.exe that records its own PID and sleeps 60s.
		childScript := `$PID | Set-Content -LiteralPath '` + pidFile + `'; Start-Sleep -Seconds 60`
		cmdStr := `cmd.exe /c powershell.exe -NoProfile -NonInteractive -Command "` + childScript + `"`

		store := newBashJobStore()
		ctx, cancel := context.WithCancel(context.Background())
		defer cancel()

		doneCh := make(chan map[string]any, 1)
		if useBackgroundKill {
			res := store.runCommand(ctx, execReq{
				Cwd:        dir,
				Command:    cmdStr,
				Timeout:    60,
				Background: true,
				YieldMs:    150,
				JobID:      "win-job-tree",
			})
			if res["running"] != true {
				t.Fatalf("expected background job, got %#v", res)
			}
		} else {
			go func() {
				doneCh <- store.runCommand(ctx, execReq{
					Cwd:     dir,
					Command: cmdStr,
					Timeout: 60,
				})
			}()
		}

		// Wait until the grandchild writes its PID and confirm it is alive.
		var grandchildPID uint32
		deadline := time.Now().Add(10 * time.Second)
		for time.Now().Before(deadline) {
			data, err := os.ReadFile(pidFile)
			if err == nil {
				text := strings.TrimSpace(string(data))
				if v, parseErr := strconv.ParseUint(text, 10, 32); parseErr == nil && v > 0 {
					grandchildPID = uint32(v)
					break
				}
			}
			time.Sleep(50 * time.Millisecond)
		}
		if grandchildPID == 0 {
			if useBackgroundKill {
				store.kill("win-job-tree")
			}
			t.Fatal("grandchild process never wrote its PID file")
		}
		if !isWindowsProcessAlive(grandchildPID) {
			t.Fatalf("grandchild PID %d was not alive before termination", grandchildPID)
		}

		started := time.Now()
		if useBackgroundKill {
			killed := store.kill("win-job-tree")
			if killed["running"] != false || killed["exitCode"] != -1 {
				t.Fatalf("unexpected kill result: %#v", killed)
			}
		} else {
			cancel()
			select {
			case res := <-doneCh:
				if res["error"] != "Cancelled/timeout" {
					t.Fatalf("expected Cancelled/timeout, got %#v", res)
				}
			case <-time.After(5 * time.Second):
				t.Fatal("cancelled command did not exit promptly")
			}
		}
		if elapsed := time.Since(started); elapsed > 4*time.Second {
			t.Fatalf("process-tree termination took too long: %s", elapsed)
		}

		// Verify the grandchild died immediately via Windows Job Object termination.
		checkDeadline := time.Now().Add(1 * time.Second)
		for isWindowsProcessAlive(grandchildPID) && time.Now().Before(checkDeadline) {
			time.Sleep(25 * time.Millisecond)
		}
		if isWindowsProcessAlive(grandchildPID) {
			// Clean up leaked test process if the assertion fails.
			_ = taskkillTree(int(grandchildPID), 2*time.Second)
			t.Fatalf("grandchild PID %d survived Job Object termination!", grandchildPID)
		}
	}

	t.Run("sync_cancel", func(t *testing.T) { runCase(t, false) })
	t.Run("background_kill", func(t *testing.T) { runCase(t, true) })
}

func TestWindowsConcurrentCommandsNoPipeHandleInheritanceDeadlock(t *testing.T) {
	dir := t.TempDir()
	store := newBashJobStore()

	// Start a long-running slow command first.
	slow := store.runCommand(context.Background(), execReq{
		Cwd:        dir,
		Command:    "Start-Sleep -Seconds 15",
		Timeout:    30,
		Background: true,
		YieldMs:    100,
		JobID:      "win-slow-pipe",
	})
	if slow["running"] != true {
		t.Fatalf("expected slow command to yield, got %#v", slow)
	}
	defer store.kill("win-slow-pipe")

	// Concurrently run a fast command; if pipe handles leaked across concurrent CreateProcess calls,
	// Wait() would stall waiting for the slow process to close the inherited write pipe.
	started := time.Now()
	fast := store.runCommand(context.Background(), execReq{
		Cwd:     dir,
		Command: "Write-Output 'concurrent-fast-ok'",
		Timeout: 10,
	})
	elapsed := time.Since(started)
	if fast["exitCode"] != 0 || !strings.Contains(fast["output"].(string), "concurrent-fast-ok") {
		t.Fatalf("fast concurrent command failed: %#v", fast)
	}
	if elapsed > 4*time.Second {
		t.Fatalf("fast command stalled on concurrent pipe inheritance: %s", elapsed)
	}
}

func TestWindowsUTF8PowerShellAndOEMDecoding(t *testing.T) {
	dir := t.TempDir()
	res := runCommand(context.Background(), execReq{
		Cwd:     dir,
		Command: "Write-Output '中文UTF8输出-OK'",
		Timeout: 15,
	})
	if res["exitCode"] != 0 {
		t.Fatalf("PowerShell UTF-8 command failed: %#v", res)
	}
	out, _ := res["output"].(string)
	if !utf8.ValidString(out) || !strings.Contains(out, "中文UTF8输出-OK") {
		t.Fatalf("PowerShell UTF-8 output corrupted: %q", out)
	}

	// Verify winOutputDecoder passes UTF-8 cleanly and decodes non-UTF-8 OEM/ACP bytes (e.g. GBK from robocopy).
	var buf bytes.Buffer
	dec := newWinOutputDecoder(&buf)
	dec.Write([]byte("UTF8行: 你好\r\n"))
	// GBK bytes for "总计" (0xD7 0xDC 0xBC 0xC6) followed by newline.
	gbkBytes := []byte{0xD7, 0xDC, 0xBC, 0xC6, '\r', '\n'}
	dec.Write(gbkBytes)
	dec.Flush()
	decoded := buf.String()
	if !utf8.ValidString(decoded) {
		t.Fatalf("decoded output is not valid UTF-8: %q", decoded)
	}
	if !strings.Contains(decoded, "UTF8行: 你好") {
		t.Fatalf("UTF-8 line lost: %q", decoded)
	}
	if windows.GetACP() == 936 && !strings.Contains(decoded, "总计") {
		t.Fatalf("GBK line was not decoded to UTF-8 on CP936 Windows: %q", decoded)
	}
}
