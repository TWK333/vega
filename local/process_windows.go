//go:build windows

package main

import (
	"bytes"
	"context"
	"fmt"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strconv"
	"strings"
	"sync"
	"syscall"
	"time"
	"unicode/utf16"
	"unicode/utf8"
	"unsafe"

	"golang.org/x/sys/windows"
)

const (
	createNoWindow = windows.CREATE_NO_WINDOW

	cpACP             = 0
	cpOEMCP           = 1
	mbErrInvalidChars = 0x00000008
)

func detachConsole() {
	// Detach only this process; never hide or close the user's parent terminal.
	_, _, _ = syscall.NewLazyDLL("kernel32.dll").NewProc("FreeConsole").Call()
}

func configureCommand(cmd *exec.Cmd) {
	cmd.SysProcAttr = &syscall.SysProcAttr{HideWindow: true, CreationFlags: createNoWindow}
	cmd.Cancel = func() error {
		if cmd.Process == nil {
			return nil
		}
		return taskkillTree(cmd.Process.Pid, 3*time.Second)
	}
}

func taskkillTree(pid int, timeout time.Duration) error {
	if pid <= 0 {
		return nil
	}
	ctx, cancel := context.WithTimeout(context.Background(), timeout)
	defer cancel()
	kill := exec.CommandContext(ctx, "taskkill", "/PID", strconv.Itoa(pid), "/T", "/F")
	kill.SysProcAttr = &syscall.SysProcAttr{HideWindow: true, CreationFlags: createNoWindow}
	return kill.Run()
}

func shellProcessSpec(req execReq, output io.Writer) processSpec {
	shell := os.Getenv("VEGA_POWERSHELL")
	if shell == "" {
		shell = "powershell.exe"
	}
	// Configure PowerShell UTF-8 output cleanly on a dedicated preamble separated by newlines
	// so user scripts (including comments or multi-line blocks) are unaffected.
	// Native Win32 tools (e.g. robocopy.exe) emitting OEM/ACP bytes are decoded by winOutputDecoder.
	script := "$OutputEncoding = [System.Text.UTF8Encoding]::new($false)\n" +
		"try { [Console]::OutputEncoding = $OutputEncoding } catch { if ($Error.Count -gt 0) { $Error.RemoveAt(0) } }\n" +
		"try { [Console]::InputEncoding = $OutputEncoding } catch { if ($Error.Count -gt 0) { $Error.RemoveAt(0) } }\n" +
		req.Command
	return processSpec{
		Exe:    shell,
		Args:   []string{"-NoProfile", "-NonInteractive", "-Command", script},
		Dir:    req.Cwd,
		Output: output,
	}
}

func createEnvBlock(env []string) []uint16 {
	if len(env) == 0 {
		env = os.Environ()
	}
	if len(env) == 0 {
		return []uint16{0, 0}
	}
	size := 1
	for _, s := range env {
		size += len(s) + 1
	}
	block := make([]uint16, 0, size)
	for _, s := range env {
		if strings.IndexByte(s, 0) >= 0 {
			continue
		}
		block = append(block, utf16.Encode([]rune(s))...)
		block = append(block, 0)
	}
	if len(block) == 0 {
		block = append(block, 0)
	}
	block = append(block, 0)
	return block
}

func decodeWindowsCodePage(p []byte, codePage, flags uint32) (string, bool) {
	if len(p) == 0 {
		return "", true
	}
	n, err := windows.MultiByteToWideChar(codePage, flags, &p[0], int32(len(p)), nil, 0)
	if err != nil || n <= 0 {
		return "", false
	}
	wbuf := make([]uint16, n)
	n2, err := windows.MultiByteToWideChar(codePage, flags, &p[0], int32(len(p)), &wbuf[0], n)
	if err != nil || n2 <= 0 {
		return "", false
	}
	return string(utf16.Decode(wbuf[:n2])), true
}

func decodeWindowsBytes(p []byte) []byte {
	if len(p) == 0 || utf8.Valid(p) {
		return p
	}
	if s, ok := decodeWindowsCodePage(p, cpOEMCP, mbErrInvalidChars); ok {
		return []byte(s)
	}
	if s, ok := decodeWindowsCodePage(p, cpACP, mbErrInvalidChars); ok {
		return []byte(s)
	}
	if s, ok := decodeWindowsCodePage(p, cpOEMCP, 0); ok {
		return []byte(s)
	}
	if s, ok := decodeWindowsCodePage(p, cpACP, 0); ok {
		return []byte(s)
	}
	return []byte(strings.ToValidUTF8(string(p), "\uFFFD"))
}

// validUTF8PrefixBeforeIncompleteTail returns the prefix length if p is valid UTF-8
// except for an incomplete multi-byte UTF-8 sequence at the very end; otherwise -1.
func validUTF8PrefixBeforeIncompleteTail(p []byte) int {
	trimmed := trimTrailingIncompleteUTF8(p)
	if len(trimmed) < len(p) && utf8.Valid(trimmed) {
		return len(trimmed)
	}
	return -1
}

type winOutputDecoder struct {
	dst     io.Writer
	pending []byte
}

func newWinOutputDecoder(dst io.Writer) *winOutputDecoder {
	return &winOutputDecoder{dst: dst}
}

func (d *winOutputDecoder) Write(chunk []byte) {
	if d.dst == nil || len(chunk) == 0 {
		return
	}
	d.pending = append(d.pending, chunk...)
	for {
		idx := bytes.IndexByte(d.pending, '\n')
		if idx < 0 {
			break
		}
		line := d.pending[:idx+1]
		_, _ = d.dst.Write(decodeWindowsBytes(line))
		d.pending = d.pending[idx+1:]
	}
	if len(d.pending) == 0 {
		d.pending = d.pending[:0]
		return
	}
	if utf8.Valid(d.pending) {
		_, _ = d.dst.Write(d.pending)
		d.pending = d.pending[:0]
		return
	}
	if prefix := validUTF8PrefixBeforeIncompleteTail(d.pending); prefix >= 0 {
		if prefix > 0 {
			_, _ = d.dst.Write(d.pending[:prefix])
			remaining := make([]byte, len(d.pending)-prefix)
			copy(remaining, d.pending[prefix:])
			d.pending = remaining
		}
		return
	}
	// Non-UTF-8 partial line (e.g. OEM/GBK progress without newline): flush once buffer is large
	// or ends on an ASCII control/punctuation byte (< 0x40, never a GBK lead or trail byte).
	if len(d.pending) >= 4096 || d.pending[len(d.pending)-1] < 0x40 {
		_, _ = d.dst.Write(decodeWindowsBytes(d.pending))
		d.pending = d.pending[:0]
	}
}

func (d *winOutputDecoder) Flush() {
	if d.dst == nil || len(d.pending) == 0 {
		return
	}
	_, _ = d.dst.Write(decodeWindowsBytes(d.pending))
	d.pending = d.pending[:0]
}

type windowsManagedProcess struct {
	mu     sync.Mutex
	pid    int
	proc   windows.Handle
	job    windows.Handle
	exited bool
	closed bool

	pipeMu        sync.Mutex
	pipeRead      windows.Handle
	pipeOpen      bool
	pipeCancelled bool
	pipeDone      chan struct{}
}

func startManagedProcess(spec processSpec) (managedProcess, error) {
	exePath := spec.Exe
	if !filepath.IsAbs(exePath) && !strings.ContainsAny(exePath, `/\`) {
		resolved, err := exec.LookPath(exePath)
		if err != nil {
			return nil, err
		}
		exePath = resolved
	}
	appNamePtr, err := windows.UTF16PtrFromString(exePath)
	if err != nil {
		return nil, err
	}
	cmdLine := windows.ComposeCommandLine(append([]string{spec.Exe}, spec.Args...))
	cmdLinePtr, err := windows.UTF16PtrFromString(cmdLine)
	if err != nil {
		return nil, err
	}
	var dirPtr *uint16
	if spec.Dir != "" {
		dirPtr, err = windows.UTF16PtrFromString(spec.Dir)
		if err != nil {
			return nil, err
		}
	}

	// Create non-inheritable anonymous pipe, then explicitly mark ONLY pipeWrite inheritable
	// and whitelist it via PROC_THREAD_ATTRIBUTE_HANDLE_LIST so concurrent commands never
	// inherit each other's pipe write handles (preventing EOF deadlocks).
	var pipeRead, pipeWrite windows.Handle
	if err := windows.CreatePipe(&pipeRead, &pipeWrite, nil, 0); err != nil {
		return nil, fmt.Errorf("create pipe: %w", err)
	}
	cleanupPipeRead := true
	cleanupPipeWrite := true
	defer func() {
		if cleanupPipeRead && pipeRead != 0 {
			_ = windows.CloseHandle(pipeRead)
		}
		if cleanupPipeWrite && pipeWrite != 0 {
			_ = windows.CloseHandle(pipeWrite)
		}
	}()
	if err := windows.SetHandleInformation(pipeWrite, windows.HANDLE_FLAG_INHERIT, windows.HANDLE_FLAG_INHERIT); err != nil {
		return nil, fmt.Errorf("mark pipe write inheritable: %w", err)
	}

	nulPtr, err := windows.UTF16PtrFromString("NUL")
	if err != nil {
		return nil, err
	}
	nulHandle, err := windows.CreateFile(
		nulPtr,
		windows.GENERIC_READ,
		windows.FILE_SHARE_READ|windows.FILE_SHARE_WRITE,
		nil,
		windows.OPEN_EXISTING,
		windows.FILE_ATTRIBUTE_NORMAL,
		0,
	)
	if err != nil {
		return nil, fmt.Errorf("open NUL: %w", err)
	}
	defer func() {
		if nulHandle != 0 && nulHandle != windows.InvalidHandle {
			_ = windows.CloseHandle(nulHandle)
		}
	}()
	if err := windows.SetHandleInformation(nulHandle, windows.HANDLE_FLAG_INHERIT, windows.HANDLE_FLAG_INHERIT); err != nil {
		return nil, fmt.Errorf("mark NUL inheritable: %w", err)
	}

	attrList, err := windows.NewProcThreadAttributeList(1)
	if err != nil {
		return nil, fmt.Errorf("init proc thread attribute list: %w", err)
	}
	defer attrList.Delete()

	handles := []windows.Handle{nulHandle, pipeWrite}
	if err := attrList.Update(
		windows.PROC_THREAD_ATTRIBUTE_HANDLE_LIST,
		unsafe.Pointer(&handles[0]),
		uintptr(len(handles))*unsafe.Sizeof(handles[0]),
	); err != nil {
		return nil, fmt.Errorf("update handle list attribute: %w", err)
	}

	// Create per-command Job Object with KILL_ON_JOB_CLOSE (no breakaway).
	var job windows.Handle
	if j, jobErr := windows.CreateJobObject(nil, nil); jobErr == nil {
		info := windows.JOBOBJECT_EXTENDED_LIMIT_INFORMATION{
			BasicLimitInformation: windows.JOBOBJECT_BASIC_LIMIT_INFORMATION{
				LimitFlags: windows.JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE,
			},
		}
		if _, setErr := windows.SetInformationJobObject(
			j,
			windows.JobObjectExtendedLimitInformation,
			uintptr(unsafe.Pointer(&info)),
			uint32(unsafe.Sizeof(info)),
		); setErr == nil {
			job = j
		} else {
			_ = windows.CloseHandle(j)
		}
	}
	cleanupJob := true
	defer func() {
		if cleanupJob && job != 0 {
			_ = windows.CloseHandle(job)
		}
	}()

	var si windows.StartupInfoEx
	si.Cb = uint32(unsafe.Sizeof(si))
	si.Flags = windows.STARTF_USESTDHANDLES | windows.STARTF_USESHOWWINDOW
	si.ShowWindow = windows.SW_HIDE
	si.StdInput = nulHandle
	si.StdOutput = pipeWrite
	si.StdErr = pipeWrite
	si.ProcThreadAttributeList = attrList.List()

	envBlock := createEnvBlock(spec.Env)
	flags := uint32(windows.CREATE_NO_WINDOW | windows.CREATE_SUSPENDED | windows.CREATE_UNICODE_ENVIRONMENT | windows.EXTENDED_STARTUPINFO_PRESENT)

	var pi windows.ProcessInformation
	err = windows.CreateProcess(
		appNamePtr,
		cmdLinePtr,
		nil,
		nil,
		true,
		flags,
		&envBlock[0],
		dirPtr,
		&si.StartupInfo,
		&pi,
	)
	runtime.KeepAlive(handles)
	runtime.KeepAlive(envBlock)
	if err != nil {
		return nil, err
	}

	// Close parent copies of inherited handles immediately so pipe EOF triggers when the child tree exits.
	_ = windows.CloseHandle(pipeWrite)
	pipeWrite = 0
	cleanupPipeWrite = false
	_ = windows.CloseHandle(nulHandle)
	nulHandle = 0

	if job != 0 {
		if assignErr := windows.AssignProcessToJobObject(job, pi.Process); assignErr != nil {
			// In restricted nested-job environments returning ERROR_ACCESS_DENIED, fall back to bounded taskkill /T /F.
			_ = windows.CloseHandle(job)
			job = 0
		}
	}

	if _, resumeErr := windows.ResumeThread(pi.Thread); resumeErr != nil {
		if job != 0 {
			_ = windows.TerminateJobObject(job, 1)
		} else {
			_ = windows.TerminateProcess(pi.Process, 1)
		}
		_ = windows.CloseHandle(pi.Thread)
		_ = windows.CloseHandle(pi.Process)
		return nil, fmt.Errorf("resume process: %w", resumeErr)
	}
	_ = windows.CloseHandle(pi.Thread)

	p := &windowsManagedProcess{
		pid:      int(pi.ProcessId),
		proc:     pi.Process,
		job:      job,
		pipeRead: pipeRead,
		pipeOpen: true,
		pipeDone: make(chan struct{}),
	}
	cleanupPipeRead = false
	cleanupJob = false

	go func() {
		defer close(p.pipeDone)
		defer p.closePipeRead()
		dec := newWinOutputDecoder(spec.Output)
		buf := make([]byte, 16<<10)
		for {
			p.pipeMu.Lock()
			cancelled := p.pipeCancelled
			p.pipeMu.Unlock()
			if cancelled {
				break
			}
			var n uint32
			readErr := windows.ReadFile(pipeRead, buf, &n, nil)
			if n > 0 {
				dec.Write(buf[:n])
			}
			if readErr != nil {
				break
			}
		}
		dec.Flush()
	}()

	return p, nil
}

func (p *windowsManagedProcess) closePipeRead() {
	p.pipeMu.Lock()
	if p.pipeOpen && p.pipeRead != 0 {
		_ = windows.CloseHandle(p.pipeRead)
	}
	p.pipeOpen = false
	p.pipeRead = 0
	p.pipeMu.Unlock()
}

func (p *windowsManagedProcess) cancelPipeRead() {
	p.pipeMu.Lock()
	p.pipeCancelled = true
	if p.pipeOpen && p.pipeRead != 0 {
		_ = windows.CancelIoEx(p.pipeRead, nil)
	}
	p.pipeMu.Unlock()
}

func (p *windowsManagedProcess) Pid() int {
	return p.pid
}

func (p *windowsManagedProcess) Wait() (int, error) {
	p.mu.Lock()
	proc := p.proc
	p.mu.Unlock()
	if proc == 0 {
		return -1, fmt.Errorf("process handle closed")
	}

	ev, err := windows.WaitForSingleObject(proc, windows.INFINITE)
	if err != nil {
		return -1, err
	}
	if ev != windows.WAIT_OBJECT_0 {
		return -1, fmt.Errorf("unexpected wait status %d", ev)
	}

	var exitCode uint32
	if err := windows.GetExitCodeProcess(proc, &exitCode); err != nil {
		return -1, err
	}

	p.mu.Lock()
	p.exited = true
	p.mu.Unlock()

	// Drain remaining pipe output for up to 2 seconds after process exit.
	timer := time.NewTimer(2 * time.Second)
	select {
	case <-p.pipeDone:
		timer.Stop()
	case <-timer.C:
		p.cancelPipeRead()
		retry := time.NewTicker(25 * time.Millisecond)
		drainWait := time.NewTimer(500 * time.Millisecond)
	drainLoop:
		for {
			select {
			case <-p.pipeDone:
				break drainLoop
			case <-retry.C:
				p.cancelPipeRead()
			case <-drainWait.C:
				break drainLoop
			}
		}
		retry.Stop()
		drainWait.Stop()
	}

	return int(int32(exitCode)), nil
}

func (p *windowsManagedProcess) Kill() error {
	p.mu.Lock()
	if p.closed {
		p.mu.Unlock()
		return nil
	}
	if p.job != 0 {
		// Hold p.mu across non-blocking TerminateJobObject so Close() cannot CloseHandle
		// concurrently and expose a recycled Windows handle value.
		err := windows.TerminateJobObject(p.job, 1)
		p.mu.Unlock()
		if err == windows.ERROR_ACCESS_DENIED {
			return nil
		}
		return err
	}
	pid := p.pid
	exited := p.exited
	p.mu.Unlock()

	if !exited && pid > 0 {
		err := taskkillTree(pid, 3*time.Second)
		p.mu.Lock()
		if !p.closed && !p.exited && p.proc != 0 {
			_ = windows.TerminateProcess(p.proc, 1)
		}
		p.mu.Unlock()
		return err
	}
	return nil
}

func (p *windowsManagedProcess) Close() error {
	p.mu.Lock()
	if p.closed {
		p.mu.Unlock()
		return nil
	}
	p.closed = true
	var firstErr error
	if p.job != 0 {
		if err := windows.CloseHandle(p.job); err != nil && firstErr == nil {
			firstErr = err
		}
		p.job = 0
	}
	if p.proc != 0 {
		if err := windows.CloseHandle(p.proc); err != nil && firstErr == nil {
			firstErr = err
		}
		p.proc = 0
	}
	p.mu.Unlock()

	p.cancelPipeRead()
	return firstErr
}
