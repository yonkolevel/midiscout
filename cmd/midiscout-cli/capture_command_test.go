package main

import (
	"bufio"
	"bytes"
	"context"
	"encoding/csv"
	"encoding/json"
	"errors"
	"fmt"
	"io"

	"gitlab.com/gomidi/midi/v2/drivers"
	"midiscout/devices"
	"os"
	"os/exec"
	"runtime"
	"strings"
	"sync"
	"syscall"
	"testing"
	"time"
)

type commandCaptureFixture struct {
	emitter  devices.EventEmitter
	startErr error
	stops    int
	target   string
	burst    bool
}

func (s *commandCaptureFixture) Start() error {
	if s.startErr != nil {
		return s.startErr
	}
	s.emitter.Emit("connected_devices", map[string]bool{})
	if s.burst {
		var wg sync.WaitGroup
		for i := 0; i < 100; i++ {
			wg.Add(1)
			go func(id int) {
				defer wg.Done()
				s.emitter.Emit("midi_message", &devices.MIDIMessage{ID: id, Type: devices.NoteOn, Channel: 1, DeviceID: "Keys, \"A\"\nUSB"})
			}(i)
		}
		wg.Wait()
	}
	return nil
}
func (s *commandCaptureFixture) Stop() {
	s.stops++
	s.emitter.Emit("midi_message", &devices.MIDIMessage{ID: 999, Type: devices.NoteOn})
}
func (s *commandCaptureFixture) EnableVirtualDestination() error { return nil }
func (s *commandCaptureFixture) SpyOnOutput(target string) error { s.target = target; return nil }

func TestCaptureCommandStartupBurstHonorsLimit(t *testing.T) {
	for _, kind := range []string{"listen", "export", "virtual", "spy"} {
		t.Run(kind, func(t *testing.T) {
			var stdout, stderr bytes.Buffer
			session := &commandCaptureFixture{burst: true}
			args := []string{"--max", "10", "--duration", "1s"}
			if kind == "spy" {
				args = append([]string{"fixture output"}, args...)
			}
			code := runCaptureCommand(kind, args, &stdout, &stderr, func(e devices.EventEmitter) captureSession { session.emitter = e; return session })
			if code != 0 || stderr.Len() != 0 || session.stops != 1 {
				t.Fatalf("code=%d stops=%d stderr=%s", code, session.stops, &stderr)
			}
			if kind == "spy" && session.target != "fixture output" {
				t.Fatalf("target=%q", session.target)
			}
			count := 0
			if kind == "export" {
				var data struct {
					Count    int
					Messages []devices.MIDIMessage
				}
				if err := json.Unmarshal(stdout.Bytes(), &data); err != nil {
					t.Fatal(err)
				}
				count = len(data.Messages)
				if data.Count != count {
					t.Fatal("inconsistent count")
				}
			} else {
				dec := json.NewDecoder(&stdout)
				for dec.More() {
					var row struct {
						Event string
						Data  json.RawMessage
					}
					if err := dec.Decode(&row); err != nil {
						t.Fatal(err)
					}
					if row.Event == "midi_message" {
						count++
					}
				}
			}
			if count != 10 {
				t.Fatalf("captured %d; want 10", count)
			}
		})
	}
}

func TestCaptureCommandValidationBeforeStartup(t *testing.T) {
	for _, kind := range []string{"listen", "export", "virtual", "spy"} {
		cases := [][]string{{"--max", "-1"}, {"--duration", "-1s"}, {"--unknown"}, {"--max", "oops"}}
		if kind == "listen" || kind == "export" {
			cases = append(cases, []string{"--channel", "17"}, []string{"--channel", "-1"}, []string{"--type", "NoSuchType"})
		}
		if kind == "export" {
			cases = append(cases, []string{"--format", "bogus"})
		}
		for _, args := range cases {
			t.Run(kind+strings.Join(args, " "), func(t *testing.T) {
				var stdout, stderr bytes.Buffer
				if kind == "spy" {
					args = append([]string{"fixture"}, args...)
				}
				path := t.TempDir() + "/untouched.json"
				if kind == "export" {
					args = append(args, "--output", path)
				}
				code := runCaptureCommand(kind, args, &stdout, &stderr, func(devices.EventEmitter) captureSession { t.Fatal("started invalid command"); return nil })
				if code != 1 || stdout.Len() != 0 {
					t.Fatalf("code=%d stdout=%s", code, &stdout)
				}
				var entry logEntry
				if err := json.Unmarshal(bytes.TrimSpace(stderr.Bytes()), &entry); err != nil || entry.Level != "error" {
					t.Fatalf("stderr=%s err=%v", &stderr, err)
				}
				if _, err := os.Stat(path); !os.IsNotExist(err) {
					t.Fatalf("invalid command created file: %v", err)
				}
			})
		}
	}
}

func TestCaptureCommandEmptyDurationHelpAndFailures(t *testing.T) {
	for _, kind := range []string{"listen", "export", "virtual", "spy"} {
		for _, scenario := range []string{"empty", "help", "startup failure", "output failure", "stderr failure"} {
			t.Run(kind+"/"+scenario, func(t *testing.T) {
				var stdout, stderr bytes.Buffer
				var out io.Writer = &stdout
				var errout io.Writer = &stderr
				args := []string{"--duration", "1ms"}
				if kind == "spy" {
					args = append([]string{"fixture"}, args...)
				}
				s := &commandCaptureFixture{}
				switch scenario {
				case "help":
					args = []string{"--help"}
				case "startup failure":
					s.startErr = errors.New("cannot start \"fixture\"\n")
				case "output failure":
					out = &failingCLIWriter{}
				case "stderr failure":
					s.startErr = errors.New("startup")
					errout = &failingCLIWriter{}
				}
				code := runCaptureCommand(kind, args, out, errout, func(e devices.EventEmitter) captureSession {
					if scenario == "help" {
						t.Fatal("help started capture")
					}
					s.emitter = e
					return s
				})
				want := 0
				if strings.Contains(scenario, "failure") {
					want = 1
				}
				if code != want {
					t.Fatalf("code=%d stderr=%s", code, &stderr)
				}
				stops := 1
				if scenario == "help" {
					stops = 0
				}
				if s.stops != stops {
					t.Fatalf("stops=%d", s.stops)
				}
				if scenario == "empty" && kind == "export" && !strings.Contains(stdout.String(), `"messages": []`) {
					t.Fatalf("empty contract: %s", &stdout)
				}
			})
		}
	}
}

func TestExportWritersRoundTripAndFailures(t *testing.T) {
	messages := []devices.MIDIMessage{{Type: devices.SysEx, ID: 1, DeviceID: "Keys, \"A\"\nUSB", Data: []int{0x7D, 1}}, {Type: devices.Start, ID: 2}}
	for _, format := range []string{"json", "csv"} {
		t.Run(format, func(t *testing.T) {
			var out bytes.Buffer
			write := writeJSON
			if format == "csv" {
				write = writeCSV
			}
			if err := write(&out, messages); err != nil {
				t.Fatal(err)
			}
			if format == "json" {
				var doc struct {
					Count    int
					Messages []devices.MIDIMessage
				}
				if err := json.Unmarshal(out.Bytes(), &doc); err != nil {
					t.Fatal(err)
				}
				if doc.Count != 2 || doc.Messages[0].DeviceID != messages[0].DeviceID || doc.Messages[1].Type != devices.Start {
					t.Fatalf("doc=%+v", doc)
				}
			} else {
				rows, err := csv.NewReader(&out).ReadAll()
				if err != nil {
					t.Fatal(err)
				}
				if len(rows) != 3 || rows[1][6] != messages[0].DeviceID || rows[1][8] != "7D 01" || rows[2][1] != "Start" {
					t.Fatalf("rows=%q", rows)
				}
			}
			for _, short := range []bool{false, true} {
				if err := write(&failingCLIWriter{short: short}, messages); err == nil {
					t.Fatal("lost writer/flush failure")
				}
			}
		})
	}
}

func TestCaptureCommandZeroLimitsAreUnlimited(t *testing.T) {
	for _, kind := range []string{"listen", "export", "virtual", "spy"} {
		t.Run(kind, func(t *testing.T) {
			var stdout, stderr bytes.Buffer
			session := &commandCaptureFixture{burst: true}
			args := []string{"--max", "0", "--duration", "1ms"}
			if kind == "spy" {
				args = append(args, "fixture output")
			}
			code := runCaptureCommand(kind, args, &stdout, &stderr, func(e devices.EventEmitter) captureSession { session.emitter = e; return session })
			if code != 0 {
				t.Fatalf("code=%d stderr=%s", code, &stderr)
			}
			count := 0
			if kind == "export" {
				var doc struct{ Count int }
				if err := json.Unmarshal(stdout.Bytes(), &doc); err != nil {
					t.Fatal(err)
				}
				count = doc.Count
			} else {
				dec := json.NewDecoder(&stdout)
				for dec.More() {
					var row eventEnvelope
					if err := dec.Decode(&row); err != nil {
						t.Fatal(err)
					}
					if row.Event == "midi_message" {
						count++
					}
				}
			}
			if count != 100 {
				t.Fatalf("unlimited count=%d", count)
			}
		})
	}
}

func TestCaptureCommandExportFileAndCreateFailure(t *testing.T) {
	for _, format := range []string{"json", "csv"} {
		for _, fail := range []bool{false, true} {
			t.Run(fmt.Sprintf("%s/%v", format, fail), func(t *testing.T) {
				var stdout, stderr bytes.Buffer
				path := t.TempDir() + "/capture.\"quoted\"\n" + format
				if fail {
					path += "/missing/file"
				}
				session := &commandCaptureFixture{burst: true}
				code := runCaptureCommand("export", []string{"--output", path, "--format", format, "--max", "10"}, &stdout, &stderr, func(e devices.EventEmitter) captureSession { session.emitter = e; return session })
				want := 0
				if fail {
					want = 1
				}
				if code != want || stdout.Len() != 0 || session.stops != 1 {
					t.Fatalf("code=%d stdout=%s stops=%d", code, &stdout, session.stops)
				}
				if fail {
					var entry logEntry
					if err := json.Unmarshal(bytes.TrimSpace(stderr.Bytes()), &entry); err != nil || entry.Level != "error" {
						t.Fatalf("stderr=%q error=%v", &stderr, err)
					}
					return
				}
				data, err := os.ReadFile(path)
				if err != nil {
					t.Fatal(err)
				}
				if format == "json" {
					var doc struct{ Count int }
					if err := json.Unmarshal(data, &doc); err != nil || doc.Count != 10 {
						t.Fatalf("doc=%s error=%v", data, err)
					}
				} else {
					rows, err := csv.NewReader(bytes.NewReader(data)).ReadAll()
					if err != nil || len(rows) != 11 {
						t.Fatalf("rows=%q error=%v", rows, err)
					}
				}
			})
		}
	}
}

func TestCaptureCommandEncodingFailureTerminates(t *testing.T) {
	var stdout, stderr bytes.Buffer
	session := &encodingFailureSession{}
	code := runCaptureCommand("listen", []string{"--duration", "0"}, &stdout, &stderr, func(e devices.EventEmitter) captureSession { session.emitter = e; return session })
	if code != 1 || session.stops != 1 || stdout.Len() != 0 {
		t.Fatalf("code=%d stops=%d stdout=%s", code, session.stops, &stdout)
	}
	var entry logEntry
	if err := json.Unmarshal(bytes.TrimSpace(stderr.Bytes()), &entry); err != nil || entry.Level != "error" {
		t.Fatalf("stderr=%q error=%v", &stderr, err)
	}
}

type encodingFailureSession struct{ commandCaptureFixture }

func (s *encodingFailureSession) Start() error { s.emitter.Emit("bad", make(chan int)); return nil }

type closingCaptureWriter struct {
	bytes.Buffer
	writeErr, closeErr error
	closed             int
}

func (w *closingCaptureWriter) Write(p []byte) (int, error) {
	if w.writeErr != nil {
		return 0, w.writeErr
	}
	return w.Buffer.Write(p)
}
func (w *closingCaptureWriter) Close() error { w.closed++; return w.closeErr }

func TestExportOutputPropagatesWriteFlushAndCloseErrors(t *testing.T) {
	closeErr := errors.New("close failed")
	writeErr := errors.New("write failed")
	for _, format := range []string{"json", "csv"} {
		for _, failWrite := range []bool{false, true} {
			t.Run(fmt.Sprintf("%s/%v", format, failWrite), func(t *testing.T) {
				w := &closingCaptureWriter{closeErr: closeErr}
				if failWrite {
					w.writeErr = writeErr
				}
				err := writeCaptureOutput(captureOptions{format: format, output: "fixture"}, io.Discard, []devices.MIDIMessage{}, func(string) (io.WriteCloser, error) { return w, nil })
				if !errors.Is(err, closeErr) || (failWrite && !errors.Is(err, writeErr)) || w.closed != 1 {
					t.Fatalf("err=%v closed=%d", err, w.closed)
				}
			})
		}
	}
}

func TestCaptureCommandSignalHelper(t *testing.T) {
	kind := os.Getenv("MIDISCOUT_TEST_SIGNAL_KIND")
	if kind == "" {
		return
	}
	s := &signalCaptureFixture{}
	args := []string{"--duration", "0", "--max", "0"}
	if kind == "spy" {
		args = append([]string{"owned fixture"}, args...)
	}
	code := runCaptureCommand(kind, args, os.Stdout, os.Stderr, func(e devices.EventEmitter) captureSession { s.emitter = e; return s })
	if s.stops != 1 {
		os.Exit(9)
	}
	os.Exit(code)
}

type signalCaptureFixture struct{ commandCaptureFixture }

func (s *signalCaptureFixture) Start() error {
	s.emitter.Emit("midi_message", &devices.MIDIMessage{Type: devices.NoteOn, ID: 1})
	s.emitter.LogInfo("ready")
	return nil
}
func (s *signalCaptureFixture) Stop() { s.commandCaptureFixture.Stop(); s.emitter.LogInfo("stopped") }

func TestCaptureCommandInterruptAndTerminationCleanUp(t *testing.T) {
	if runtime.GOOS == "windows" {
		t.Skip("os.Process.Signal interrupt/termination requires Unix")
	}
	for _, kind := range []string{"listen", "export", "virtual", "spy"} {
		for _, sig := range []os.Signal{os.Interrupt, syscall.SIGTERM} {
			t.Run(kind+"/"+sig.String(), func(t *testing.T) {
				ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
				defer cancel()
				cmd := exec.CommandContext(ctx, os.Args[0], "-test.run=^TestCaptureCommandSignalHelper$")
				cmd.Env = append(os.Environ(), "MIDISCOUT_TEST_SIGNAL_KIND="+kind)
				var stdout bytes.Buffer
				cmd.Stdout = &stdout
				stderr, err := cmd.StderrPipe()
				if err != nil {
					t.Fatal(err)
				}
				if err := cmd.Start(); err != nil {
					t.Fatal(err)
				}
				defer func() { _ = cmd.Process.Kill() }()
				scanner := bufio.NewScanner(stderr)
				if !scanner.Scan() {
					t.Fatal("missing ready log")
				}
				var entry logEntry
				if err := json.Unmarshal(scanner.Bytes(), &entry); err != nil || entry.Message != "ready" {
					t.Fatalf("ready=%s error=%v", scanner.Bytes(), err)
				}
				if err := cmd.Process.Signal(sig); err != nil {
					t.Fatal(err)
				}
				if !scanner.Scan() {
					t.Fatal("missing cleanup log")
				}
				if err := json.Unmarshal(scanner.Bytes(), &entry); err != nil || entry.Message != "stopped" {
					t.Fatalf("cleanup=%s error=%v", scanner.Bytes(), err)
				}
				if scanner.Scan() {
					t.Fatalf("unexpected log: %s", scanner.Bytes())
				}
				if err := scanner.Err(); err != nil {
					t.Fatal(err)
				}
				if err := cmd.Wait(); err != nil {
					t.Fatalf("signal exit=%v stdout=%s", err, &stdout)
				}
				if kind == "export" {
					var doc struct {
						Count    int
						Messages []devices.MIDIMessage
					}
					if err := json.Unmarshal(stdout.Bytes(), &doc); err != nil || doc.Count != 1 || len(doc.Messages) != 1 || doc.Messages[0].ID != 1 {
						t.Fatalf("signal export=%s error=%v", &stdout, err)
					}
				} else {
					var row struct {
						Event string
						Data  devices.MIDIMessage
					}
					if err := json.Unmarshal(bytes.TrimSpace(stdout.Bytes()), &row); err != nil || row.Data.ID != 1 {
						t.Fatalf("signal stream=%s error=%v", &stdout, err)
					}
				}
			})
		}
	}
}

func TestCaptureCommandSignalCleanupHelper(t *testing.T) {
	if os.Getenv("MIDISCOUT_TEST_SIGNAL_CLEANUP") == "" {
		return
	}
	for i := 0; i < 3; i++ {
		s := &commandCaptureFixture{}
		if code := runCaptureCommand("listen", []string{"--duration", "1ms"}, io.Discard, os.Stderr, func(e devices.EventEmitter) captureSession { s.emitter = e; return s }); code != 0 || s.stops != 1 {
			os.Exit(9)
		}
	}
	NewCLIEventEmitter(io.Discard, os.Stderr).LogInfo("ready")
	time.Sleep(time.Minute)
	os.Exit(8)
}

func TestCaptureCommandReleasesSignalRegistrationAcrossInvocations(t *testing.T) {
	if runtime.GOOS == "windows" {
		t.Skip("Unix process signal semantics")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	cmd := exec.CommandContext(ctx, os.Args[0], "-test.run=^TestCaptureCommandSignalCleanupHelper$")
	cmd.Env = append(os.Environ(), "MIDISCOUT_TEST_SIGNAL_CLEANUP=1")
	stderr, err := cmd.StderrPipe()
	if err != nil {
		t.Fatal(err)
	}
	if err := cmd.Start(); err != nil {
		t.Fatal(err)
	}
	defer func() { _ = cmd.Process.Kill() }()
	scanner := bufio.NewScanner(stderr)
	if !scanner.Scan() {
		t.Fatal("command did not return")
	}
	var entry logEntry
	if err := json.Unmarshal(scanner.Bytes(), &entry); err != nil || entry.Message != "ready" {
		t.Fatalf("stderr=%s error=%v", scanner.Bytes(), err)
	}
	if err := cmd.Process.Signal(syscall.SIGTERM); err != nil {
		t.Fatal(err)
	}
	err = cmd.Wait()
	var exitErr *exec.ExitError
	if !errors.As(err, &exitErr) {
		t.Fatalf("wanted default termination after command cleanup, got %v", err)
	}
	status, ok := exitErr.Sys().(syscall.WaitStatus)
	if !ok || !status.Signaled() || status.Signal() != syscall.SIGTERM {
		t.Fatalf("signal registration leaked: %v", err)
	}
}

func TestCaptureCommandSpyListErrors(t *testing.T) {
	var stdout, stderr bytes.Buffer
	code := runCaptureCommandWithOutputs("spy", []string{"--list"}, &stdout, &stderr, nil, func(w io.Writer) error {
		return writeAvailableOutputs(w, func() ([]drivers.Out, error) { return nil, errors.New("fixture enumeration failed") })
	})
	var entry logEntry
	if code != 1 || stdout.Len() != 0 || json.Unmarshal(bytes.TrimSpace(stderr.Bytes()), &entry) != nil || entry.Level != "error" || entry.Message != "failed to list output ports: fixture enumeration failed" {
		t.Fatalf("code=%d stdout=%q stderr=%q", code, &stdout, &stderr)
	}
}

func TestCaptureCommandBrokenPipeHelper(t *testing.T) {
	scenario := os.Getenv("MIDISCOUT_TEST_BROKEN_PIPE")
	if scenario == "" {
		return
	}
	kind := os.Getenv("MIDISCOUT_TEST_PIPE_KIND")
	listsOutputs := kind == "spy"
	args := []string{"--duration", "1ms"}
	if kind == "csv" {
		kind = "export"
		args = append(args, "--format", "csv")
	}
	if listsOutputs {
		args = []string{"--list"}
	}
	if kind == "spy-capture" {
		kind = "spy"
		args = append([]string{"owned fixture"}, args...)
	}
	if scenario == "validation" {
		args = []string{"--unknown"}
	}
	if scenario == "help" {
		args = []string{"--help"}
	}
	session := &commandCaptureFixture{}
	code := runCaptureCommandWithOutputs(kind, args, os.Stdout, os.Stderr, func(e devices.EventEmitter) captureSession {
		session.emitter = e
		if scenario == "stderr" {
			return &stderrFailureSession{session}
		}
		return session
	}, func(w io.Writer) error {
		return writeAvailableOutputs(w, func() ([]drivers.Out, error) { return nil, nil })
	})
	if !listsOutputs && scenario != "validation" && scenario != "help" && session.stops != 1 {
		os.Exit(9)
	}
	if scenario == "restore" {
		// With no remaining invocation, fd1 broken pipes must again take Go's
		// default SIGPIPE path rather than inherit a global ignored signal.
		NewCLIEventEmitter(io.Discard, os.Stderr).LogInfo("returned")
		_, _ = os.Stdout.Write([]byte("after invocation\n"))
		os.Exit(8)
	}
	os.Exit(code)
}

func TestCaptureCommandRealBrokenPipes(t *testing.T) {
	if runtime.GOOS == "windows" {
		t.Skip("Unix SIGPIPE policy")
	}
	for _, kind := range []string{"listen", "export", "csv", "virtual", "spy-capture", "spy"} {
		for _, scenario := range []string{"stdout", "stderr", "both", "validation", "help", "restore"} {
			t.Run(kind+"/"+scenario, func(t *testing.T) {
				if kind == "spy" && scenario == "stderr" {
					t.Skip("list success does not write stderr")
				}
				ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
				defer cancel()
				cmd := exec.CommandContext(ctx, os.Args[0], "-test.run=^TestCaptureCommandBrokenPipeHelper$")
				cmd.Env = append(os.Environ(), "MIDISCOUT_TEST_BROKEN_PIPE="+scenario, "MIDISCOUT_TEST_PIPE_KIND="+kind)
				read, write, err := os.Pipe()
				if err != nil {
					t.Fatal(err)
				}
				_ = read.Close()
				defer write.Close()
				var stderr, stdout bytes.Buffer
				cmd.Stdout = write
				cmd.Stderr = &stderr
				if scenario == "both" || scenario == "stderr" || scenario == "validation" || scenario == "help" {
					cmd.Stderr = write
				}
				if scenario == "stderr" || scenario == "validation" || scenario == "help" {
					cmd.Stdout = &stdout
				}
				err = cmd.Run()
				var exitErr *exec.ExitError
				if !errors.As(err, &exitErr) {
					t.Fatalf("wanted failure, got %v", err)
				}
				if scenario == "restore" {
					if !strings.Contains(stderr.String(), `"message":"returned"`) {
						t.Fatalf("did not return before restoration probe: %s", &stderr)
					}
					status, ok := exitErr.Sys().(syscall.WaitStatus)
					if !ok || !status.Signaled() || status.Signal() != syscall.SIGPIPE {
						t.Fatalf("SIGPIPE state leaked: %v", err)
					}
					return
				}
				if exitErr.ExitCode() != 1 {
					t.Fatalf("wanted owned cleanup then exit1, got %v stderr=%s", err, &stderr)
				}
				if scenario == "stdout" {
					var entry logEntry
					if err := json.Unmarshal(bytes.TrimSpace(stderr.Bytes()), &entry); err != nil || entry.Level != "error" {
						t.Fatalf("stderr=%q error=%v", &stderr, err)
					}
					if kind == "spy" && !strings.Contains(entry.Message, "broken pipe") {
						t.Fatalf("expected stdout broken pipe, got %q", entry.Message)
					}
				}
				if stdout.Len() != 0 {
					t.Fatalf("error wrote stdout: %s", &stdout)
				}
			})
		}
	}
}

type stderrFailureSession struct{ *commandCaptureFixture }

func (s *stderrFailureSession) Start() error { s.emitter.LogInfo("fixture startup"); return nil }
