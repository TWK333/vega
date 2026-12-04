//go:build !windows

package main

import (
	"errors"
	"io"
	"os/exec"
	"sync"
	"syscall"
	"time"
)

func detachConsole() {}

func configureCommand(cmd *exec.Cmd) {
	// Intentionally omit Pdeathsig (unsupported on macOS and causes Linux M-thread recycling kills).
	cmd.SysProcAttr = &syscall.SysProcAttr{Setpgid: true}
	cmd.Cancel = func() error {
		if cmd.Process == nil {
			return nil
		}
		return killProcessGroup(cmd.Process.Pid, nil)
	}
}

func killProcessGroup(pid int, done <-chan struct{}) error {
	if pid <= 0 {
		return nil
	}
	err := syscall.Kill(-pid, syscall.SIGTERM)
	if errors.Is(err, syscall.ESRCH) {
		return nil
	}
	timer := time.NewTimer(500 * time.Millisecond)
	defer timer.Stop()
	if done != nil {
		select {
		case <-done:
			return nil
		case <-timer.C:
		}
	} else {
		<-timer.C
	}
	killErr := syscall.Kill(-pid, syscall.SIGKILL)
	if errors.Is(killErr, syscall.ESRCH) {
		return nil
	}
	return killErr
}

func shellProcessSpec(req execReq, output io.Writer) processSpec {
	return processSpec{
		Exe:    "/bin/sh",
		Args:   []string{"-c", req.Command},
		Dir:    req.Cwd,
		Output: output,
	}
}

type unixManagedProcess struct {
	mu     sync.Mutex
	cmd    *exec.Cmd
	pid    int
	exited bool
	done   chan struct{}
}

func startManagedProcess(spec processSpec) (managedProcess, error) {
	cmd := exec.Command(spec.Exe, spec.Args...)
	cmd.Dir = spec.Dir
	if len(spec.Env) > 0 {
		cmd.Env = spec.Env
	}
	// Do NOT set Pdeathsig (breaks macOS and kills healthy background jobs when Go recycles OS threads on Linux).
	cmd.SysProcAttr = &syscall.SysProcAttr{Setpgid: true}
	cmd.WaitDelay = 2 * time.Second
	cmd.Stdout = spec.Output
	cmd.Stderr = spec.Output
	if err := cmd.Start(); err != nil {
		return nil, err
	}
	return &unixManagedProcess{
		cmd:  cmd,
		pid:  cmd.Process.Pid,
		done: make(chan struct{}),
	}, nil
}

func (p *unixManagedProcess) Pid() int {
	return p.pid
}

func (p *unixManagedProcess) Wait() (int, error) {
	err := p.cmd.Wait()
	p.mu.Lock()
	p.exited = true
	p.mu.Unlock()
	close(p.done)

	if err == nil {
		return 0, nil
	}
	var exitErr *exec.ExitError
	if errors.As(err, &exitErr) {
		return exitErr.ExitCode(), nil
	}
	return -1, err
}

func (p *unixManagedProcess) Kill() error {
	p.mu.Lock()
	exited := p.exited
	pid := p.pid
	p.mu.Unlock()
	if exited || pid <= 0 {
		return nil
	}
	err := syscall.Kill(-pid, syscall.SIGTERM)
	if errors.Is(err, syscall.ESRCH) {
		return nil
	}
	timer := time.NewTimer(500 * time.Millisecond)
	defer timer.Stop()
	select {
	case <-p.done:
		return nil
	case <-timer.C:
	}
	p.mu.Lock()
	exited = p.exited
	p.mu.Unlock()
	if exited {
		return nil
	}
	killErr := syscall.Kill(-pid, syscall.SIGKILL)
	if errors.Is(killErr, syscall.ESRCH) {
		return nil
	}
	return killErr
}

func (p *unixManagedProcess) Close() error {
	return nil
}
