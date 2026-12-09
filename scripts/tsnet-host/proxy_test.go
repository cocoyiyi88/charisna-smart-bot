package main

import (
	"net/http"
	"net/http/httptest"
	"net/url"
	"testing"
)

func TestBridgeProxyPreservesServeIdentityAndOrigin(t *testing.T) {
	backend := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.RequestURI() != "/api/session?x=1" ||
			r.Header.Get("Tailscale-User-Login") != "test@example.test" ||
			r.Header.Get("X-Forwarded-Host") != "csb-server.example.ts.net" ||
			r.Header.Get("X-Forwarded-Proto") != "https" ||
			r.Header.Get("Origin") != "https://csb-server.example.ts.net" {
			t.Error("bridge did not receive the original Serve request")
		}
		w.WriteHeader(http.StatusUnauthorized)
	}))
	defer backend.Close()
	target, err := url.Parse(backend.URL)
	if err != nil {
		t.Fatal(err)
	}
	proxy := bridgeProxy(target)
	request := httptest.NewRequest(http.MethodGet, "/api/session?x=1", nil)
	request.Header.Set("Tailscale-User-Login", "test@example.test")
	request.Header.Set("X-Forwarded-Host", "csb-server.example.ts.net")
	request.Header.Set("X-Forwarded-Proto", "https")
	request.Header.Set("Origin", "https://csb-server.example.ts.net")
	result := httptest.NewRecorder()
	proxy.ServeHTTP(result, request)
	if result.Code != http.StatusUnauthorized {
		t.Fatalf("expected the bridge status, got %d", result.Code)
	}
}
