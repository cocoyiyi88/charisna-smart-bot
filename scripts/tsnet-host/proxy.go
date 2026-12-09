package main

import (
	"net/http/httputil"
	"net/url"
)

// Requests arrive through the private listener created by ListenService.
// Tailscale Serve removes client-supplied identity headers before adding its own.
func bridgeProxy(target *url.URL) *httputil.ReverseProxy {
	return &httputil.ReverseProxy{
		Rewrite: func(request *httputil.ProxyRequest) {
			request.SetURL(target)
			for _, name := range []string{"X-Forwarded-Host", "X-Forwarded-Proto", "Tailscale-User-Login"} {
				if value := request.In.Header.Get(name); value != "" {
					request.Out.Header.Set(name, value)
				}
			}
		},
	}
}
