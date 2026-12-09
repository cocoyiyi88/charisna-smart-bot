package main

import (
	"context"
	"errors"
	"flag"
	"fmt"
	"log"
	"net/http"
	"net/url"
	"path/filepath"
	"strings"
	"time"

	"tailscale.com/tsnet"
)

func main() {
	stateDir := flag.String("state-dir", "", "absolute path to private Tailscale node state")
	serviceHost := flag.String("hostname", "", "expected HTTPS hostname of the Charisna Service")
	flag.Parse()
	if !filepath.IsAbs(*stateDir) || !strings.HasPrefix(*serviceHost, "csb-server.") || !strings.HasSuffix(*serviceHost, ".ts.net") {
		log.Fatal("provide -state-dir and the full Charisna Service -hostname")
	}
	if err := run(*stateDir, *serviceHost); err != nil {
		log.Fatal(err)
	}
}

func run(stateDir, hostname string) error {
	node := &tsnet.Server{
		Dir:           stateDir,
		Hostname:      "csb-node",
		AdvertiseTags: []string{"tag:csb-host"},
	}
	defer node.Close()

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Minute)
	defer cancel()
	if _, err := node.Up(ctx); err != nil {
		return fmt.Errorf("join tailnet: %w", err)
	}
	listener, err := node.ListenService("svc:csb-server", tsnet.ServiceModeHTTP{HTTPS: true, Port: 443})
	if err != nil {
		return fmt.Errorf("register Charisna Service listener: %w", err)
	}
	defer listener.Close()
	if strings.TrimSuffix(fmt.Sprint(listener.FQDN), ".") != hostname {
		return errors.New("Service hostname differs from the configured hostname")
	}

	bridge := &url.URL{Scheme: "http", Host: "127.0.0.1:4319"}
	server := &http.Server{
		Handler:           bridgeProxy(bridge),
		ReadHeaderTimeout: 10 * time.Second,
		ReadTimeout:       35 * time.Second,
		WriteTimeout:      40 * time.Second,
		IdleTimeout:       60 * time.Second,
	}
	log.Printf("Charisna private Service configured for https://%s", hostname)
	return server.Serve(listener)
}
