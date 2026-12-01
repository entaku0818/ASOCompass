package handler

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/entaku0818/aso-compass/backend/internal/service"
)

type spotService struct {
	configured    bool
	calls         int
	err           error
	term, country string
}

func (s *spotService) IsConfigured() bool { return s.configured }
func (s *spotService) Explore(_ context.Context, term, country string) (*service.Exploration, error) {
	s.calls++
	s.term, s.country = term, country
	return &service.Exploration{Term: term, Country: country}, s.err
}
func (s *spotService) Ideas(_ context.Context, purpose, country string) (*service.KeywordIdeas, error) {
	s.calls++
	return &service.KeywordIdeas{Purpose: purpose, Country: country}, s.err
}

func TestExplorationValidatesBeforeCallingUpstream(t *testing.T) {
	for _, query := range []string{"?term=", "?term=notes&country=xx", "?term=" + strings.Repeat("a", 101)} {
		svc := &spotService{}
		w := httptest.NewRecorder()
		NewExplorationHandler(svc).Explore(w, httptest.NewRequest(http.MethodGet, "/"+query, nil))
		if w.Code != 400 || svc.calls != 0 {
			t.Errorf("query %q: %d, calls %d", query, w.Code, svc.calls)
		}
	}
	svc := &spotService{}
	w := httptest.NewRecorder()
	NewExplorationHandler(svc).Explore(w, httptest.NewRequest(http.MethodGet, "/?term=notes&country=US", nil))
	if w.Code != 200 || svc.country != "us" || svc.term != "notes" || w.Header().Get("Cache-Control") != "no-store" {
		t.Fatalf("normal search failed %d %+v", w.Code, svc)
	}
}

func TestExplorationUpstreamFailure(t *testing.T) {
	w := httptest.NewRecorder()
	NewExplorationHandler(&spotService{err: errors.New("failure")}).Explore(w, httptest.NewRequest(http.MethodGet, "/?term=notes", nil))
	if w.Code != 502 || !strings.Contains(w.Body.String(), "未取得") {
		t.Fatal(w.Code, w.Body.String())
	}
}

func TestIdeasUnavailableAndInputBounds(t *testing.T) {
	tests := []struct {
		body       string
		configured bool
		status     int
	}{
		{`{"purpose":"会議記録","country":"jp"}`, false, 503},
		{`{"purpose":"会議記録","country":"xx"}`, true, 400},
		{`{"purpose":"x"}`, true, 400},
		{`{"purpose":"notes"} {}`, true, 400},
		{`{"purpose":"` + strings.Repeat("a", 9000) + `"}`, true, 400},
		{`{"purpose":"meeting notes","country":"us"}`, true, 200},
	}
	for _, tt := range tests {
		svc := &spotService{configured: tt.configured}
		w := httptest.NewRecorder()
		NewExplorationHandler(svc).Ideas(w, httptest.NewRequest(http.MethodPost, "/", strings.NewReader(tt.body)))
		if w.Code != tt.status {
			t.Errorf("status %d want %d: %s", w.Code, tt.status, w.Body.String())
		}
		if tt.status != 200 && svc.calls != 0 {
			t.Error("invalid input called paid upstream")
		}
	}
}

func TestIdeasQuotaBoundsPaidCalls(t *testing.T) {
	svc := &spotService{configured: true}
	handler := NewExplorationHandler(svc)
	for i := 0; i < 7; i++ {
		w := httptest.NewRecorder()
		handler.Ideas(w, httptest.NewRequest(http.MethodPost, "/", strings.NewReader(`{"purpose":"meeting notes"}`)))
		if i < 6 && w.Code != 200 {
			t.Fatalf("unexpected quota at %d", i)
		}
		if i == 6 && (w.Code != 429 || w.Header().Get("Retry-After") == "") {
			t.Fatalf("quota not enforced: %d", w.Code)
		}
	}
	if svc.calls != 6 {
		t.Fatalf("paid calls: %d", svc.calls)
	}
}

type multiSpotService struct {
	spotService
	platform string
}

func (s *multiSpotService) ExplorePlatform(_ context.Context, term, country, platform string) (*service.Exploration, error) {
	s.platform = platform
	return &service.Exploration{Term: term, Country: country, Platform: platform}, nil
}
func TestExplorePlatformValidationAndDispatch(t *testing.T) {
	svc := &multiSpotService{}
	h := NewExplorationHandler(svc)
	for _, tc := range []struct {
		value  string
		status int
	}{{"android", 200}, {"ios", 200}, {"windows", 400}} {
		w := httptest.NewRecorder()
		h.Explore(w, httptest.NewRequest(http.MethodGet, "/?term=notes&country=jp&platform="+tc.value, nil))
		if w.Code != tc.status {
			t.Fatalf("%s: %d %s", tc.value, w.Code, w.Body.String())
		}
		if tc.status == 200 && svc.platform != tc.value {
			t.Fatal("wrong platform dispatch")
		}
	}
}
