package scraper

import (
	"context"
	"io"
	"net/http"
	"strings"
	"testing"
)

func TestGooglePlayAppID(t *testing.T) {
	for _, input := range []string{"com.spotify.music", " https://play.google.com/store/apps/details?id=com.spotify.music&hl=ja&gl=JP ", "https://play.google.com/store/apps/details?hl=ja&id=com.spotify.music", "play.google.com/store/apps/details?id=com.spotify.music"} {
		id, direct, err := GooglePlayAppID(input)
		if err != nil || !direct || id != "com.spotify.music" {
			t.Fatalf("%q: %q %v %v", input, id, direct, err)
		}
	}
	for _, input := range []string{"https://evil.example/store/apps/details?id=com.spotify.music", "https://play.google.com.evil.example/store/apps/details?id=com.spotify.music", "https://play.google.com/store/apps/details?id=bad", "http://play.google.com/store/apps/details?id=com.spotify.music"} {
		if _, _, err := GooglePlayAppID(input); err == nil {
			t.Fatalf("accepted %q", input)
		}
	}
	if _, direct, err := GooglePlayAppID("録音 アプリ"); direct || err != nil {
		t.Fatal("name search rejected")
	}
}

type addTransport func(*http.Request) (*http.Response, error)

func (f addTransport) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }
func TestGooglePlayAdditionResolvesExactApp(t *testing.T) {
	s := NewGooglePlayScraper()
	calls := 0
	s.client.Transport = addTransport(func(r *http.Request) (*http.Response, error) {
		calls++
		if r.URL.Path != "/store/apps/details" || r.URL.Query().Get("id") != "com.spotify.music" {
			t.Fatalf("unexpected request %s", r.URL)
		}
		return &http.Response{StatusCode: 200, Body: io.NopCloser(strings.NewReader(`<script type="application/ld+json">{"name":"Spotify","author":{"name":"Spotify AB"}}</script>`)), Header: make(http.Header)}, nil
	})
	for _, input := range []string{"com.spotify.music", "https://play.google.com/store/apps/details?id=com.spotify.music&hl=ja"} {
		got, err := s.SearchAppsForAddition(context.Background(), input, "jp", 20)
		if err != nil || len(got) != 1 || got[0].AppInfo.Name != "Spotify" || got[0].AppInfo.BundleID != "com.spotify.music" {
			t.Fatalf("%+v %v", got, err)
		}
	}
	if calls != 2 {
		t.Fatal(calls)
	}
}
func TestGooglePlayAdditionRejectsEmptyMetadata(t *testing.T) {
	s := NewGooglePlayScraper()
	s.client.Transport = addTransport(func(r *http.Request) (*http.Response, error) {
		return &http.Response{StatusCode: 200, Body: io.NopCloser(strings.NewReader(`<html></html>`)), Header: make(http.Header)}, nil
	})
	if _, err := s.SearchAppsForAddition(context.Background(), "com.spotify.music", "jp", 20); err == nil {
		t.Fatal("empty metadata accepted")
	}
}
