package cache

import (
	"bufio"
	"context"
	"errors"
	"fmt"
	"io"
	"net"
	"strconv"
	"strings"
	"testing"
	"time"
)

func startMockRESPServer(t *testing.T) (string, func()) {
	t.Helper()
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatalf("listen mock redis: %v", err)
	}

	done := make(chan struct{})
	go func() {
		defer close(done)
		for {
			conn, err := ln.Accept()
			if err != nil {
				return
			}
			go handleRESPConn(conn)
		}
	}()

	return ln.Addr().String(), func() {
		_ = ln.Close()
		<-done
	}
}

func handleRESPConn(conn net.Conn) {
	defer conn.Close()
	r := bufio.NewReader(conn)
	for {
		args, err := readRESPArray(r)
		if err != nil {
			return
		}
		if len(args) == 0 {
			continue
		}
		cmd := strings.ToUpper(args[0])
		switch cmd {
		case "HELLO":
			_, _ = conn.Write([]byte("-ERR unknown command 'HELLO'\r\n"))
		case "CLIENT", "SELECT":
			_, _ = conn.Write([]byte("+OK\r\n"))
		case "PING":
			_, _ = conn.Write([]byte("+PONG\r\n"))
		case "GET":
			if len(args) > 1 && args[1] == "hit-key" {
				_, _ = conn.Write([]byte("$3\r\nval\r\n"))
			} else {
				_, _ = conn.Write([]byte("$-1\r\n"))
			}
		case "SET":
			// Support SetNX via NX arg
			hasNX := false
			for _, a := range args[3:] {
				if strings.EqualFold(a, "NX") {
					hasNX = true
				}
			}
			if hasNX && len(args) > 1 && args[1] == "dup-key" {
				_, _ = conn.Write([]byte("$-1\r\n"))
			} else {
				_, _ = conn.Write([]byte("+OK\r\n"))
			}
		case "DEL":
			_, _ = conn.Write([]byte(":1\r\n"))
		default:
			_, _ = conn.Write([]byte("+OK\r\n"))
		}
	}
}

func readRESPArray(r *bufio.Reader) ([]string, error) {
	line, err := r.ReadString('\n')
	if err != nil {
		return nil, err
	}
	line = strings.TrimRight(line, "\r\n")
	if !strings.HasPrefix(line, "*") {
		return strings.Fields(line), nil
	}
	n, err := strconv.Atoi(line[1:])
	if err != nil || n < 0 {
		return nil, fmt.Errorf("bad resp array len %q", line)
	}
	args := make([]string, 0, n)
	for i := 0; i < n; i++ {
		szLine, err := r.ReadString('\n')
		if err != nil {
			return nil, err
		}
		szLine = strings.TrimRight(szLine, "\r\n")
		if !strings.HasPrefix(szLine, "$") {
			args = append(args, szLine)
			continue
		}
		sz, err := strconv.Atoi(szLine[1:])
		if err != nil {
			return nil, err
		}
		buf := make([]byte, sz+2)
		if _, err := io.ReadFull(r, buf); err != nil {
			return nil, err
		}
		args = append(args, string(buf[:sz]))
	}
	return args, nil
}

func TestRedisProvider_And_MemoryProvider(t *testing.T) {
	if _, err := NewRedisProvider("://bad-url"); err == nil {
		t.Fatalf("expected error for invalid redis URL")
	}

	addr, stop := startMockRESPServer(t)
	defer stop()

	rp, err := NewRedisProvider("redis://" + addr + "/0")
	if err != nil {
		t.Fatalf("NewRedisProvider failed: %v", err)
	}
	defer func() { _ = rp.Close() }()

	ctx := context.Background()
	if err := rp.Ping(ctx); err != nil {
		t.Fatalf("Ping failed: %v", err)
	}
	if err := rp.Set(ctx, "hit-key", "val", time.Minute); err != nil {
		t.Fatalf("Set failed: %v", err)
	}
	val, err := rp.Get(ctx, "hit-key")
	if err != nil || val != "val" {
		t.Fatalf("expected 'val', got %q (%v)", val, err)
	}
	if _, err := rp.Get(ctx, "miss-key"); !errors.Is(err, ErrNotFound) {
		t.Fatalf("expected ErrNotFound, got %v", err)
	}
	ok, err := rp.SetNX(ctx, "new-key", "1", time.Minute)
	if err != nil || !ok {
		t.Fatalf("expected SetNX true, got %v (%v)", ok, err)
	}
	if err := rp.Delete(ctx, "hit-key"); err != nil {
		t.Fatalf("Delete failed: %v", err)
	}

	mem := NewMemoryProvider()
	if err := mem.Ping(ctx); err != nil {
		t.Fatalf("mem.Ping failed: %v", err)
	}
	if err := mem.Close(); err != nil {
		t.Fatalf("mem.Close failed: %v", err)
	}
}
