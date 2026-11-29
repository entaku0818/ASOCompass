package service

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/entaku0818/aso-compass/backend/internal/scraper"
)

type spotSearcher struct {
	country, term string
	err           error
	results       []scraper.SearchResult
}

func (s *spotSearcher) SearchKeyword(_ context.Context, term, country string, limit int) ([]scraper.SearchResult, error) {
	s.country, s.term = country, term
	if limit != 50 {
		panic("unbounded search")
	}
	if s.results != nil {
		return s.results, s.err
	}
	return []scraper.SearchResult{{Rank: 1, AppInfo: scraper.AppInfo{BundleID: "example.one", Name: "Example", RatingCount: 123}}}, s.err
}

func TestExplorePreservesObservedEvidenceAndNullUnknowns(t *testing.T) {
	search := &spotSearcher{}
	svc := &ExplorationService{searcher: search, hints: func(_ context.Context, term, country string) ([]scraper.KeywordSuggestion, error) {
		if term != "notes" || country != "us" {
			t.Error("wrong hint market")
		}
		return nil, errors.New("store unavailable")
	}}
	result, err := svc.Explore(context.Background(), "notes", "us")
	if err != nil {
		t.Fatal(err)
	}
	if search.country != "us" || search.term != "notes" || len(result.Results) != 1 || result.Results[0].Rank != 1 || result.Results[0].RatingCount != 123 {
		t.Fatalf("lost evidence: %+v", result)
	}
	if result.SuggestionsError == "" || result.Suggestions == nil || result.FetchedAt.IsZero() {
		t.Fatalf("missing partial-error provenance: %+v", result)
	}
	data, _ := json.Marshal(result)
	for _, expected := range []string{`"demand":null`, `"growth_rate":null`, `"competition":null`, `country=us`, `term=notes`} {
		if !strings.Contains(string(data), expected) {
			t.Errorf("missing %s: %s", expected, data)
		}
	}
}

func TestExploreFailureIsNotEmptySuccess(t *testing.T) {
	svc := &ExplorationService{searcher: &spotSearcher{err: errors.New("upstream failed")}, hints: func(context.Context, string, string) ([]scraper.KeywordSuggestion, error) { return nil, nil }}
	if result, err := svc.Explore(context.Background(), "notes", "jp"); err == nil || result != nil {
		t.Fatal("upstream failure masked")
	}
}

type aiRoundTripper func(*http.Request) (*http.Response, error)

func (f aiRoundTripper) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }

func TestIdeasReuseAIConnectionAndOverwriteProvenance(t *testing.T) {
	var prompt string
	ai := &CaptionService{apiKey: "test", httpClient: &http.Client{Transport: aiRoundTripper(func(r *http.Request) (*http.Response, error) {
		if r.Header.Get("x-api-key") != "test" || r.URL.String() != claudeAPIURL {
			t.Error("existing AI config not used")
		}
		request, _ := io.ReadAll(r.Body)
		prompt = string(request)
		content := `{"country":"invented","purpose":"invented","source":"invented","candidates":[{"term":"voice notes","reason":"Meeting notes use"}],"target":"Meeting attendees","title":"Voice Notes","subtitle":"Capture meetings","keywords":["voice","notes"],"screenshots":["Capture a meeting"],"priorities":[{"action":"Test title","metric":"Search impressions"}]}`
		body, _ := json.Marshal(map[string]any{"content": []map[string]string{{"text": content}}})
		return &http.Response{StatusCode: http.StatusOK, Body: io.NopCloser(strings.NewReader(string(body)))}, nil
	})}}
	svc := NewExplorationService(ai)
	ideas, err := svc.Ideas(context.Background(), "会議の記録", "us")
	if err != nil {
		t.Fatal(err)
	}
	if ideas.Country != "us" || ideas.Purpose != "会議の記録" || ideas.Source == "invented" || ideas.FetchedAt.IsZero() {
		t.Fatalf("untrusted provenance: %+v", ideas)
	}
	if !strings.Contains(prompt, "hypotheses") || !strings.Contains(prompt, "growth") || !strings.Contains(prompt, "会議の記録") {
		t.Fatalf("missing constraints: %s", prompt)
	}
}

func TestIdeasRejectIncompleteOutput(t *testing.T) {
	ai := &CaptionService{apiKey: "test", httpClient: &http.Client{Transport: aiRoundTripper(func(*http.Request) (*http.Response, error) {
		return &http.Response{StatusCode: http.StatusOK, Body: io.NopCloser(strings.NewReader(`{"content":[{"text":"{\"target\":\"empty\"}"}]}`))}, nil
	})}}
	if _, err := NewExplorationService(ai).Ideas(context.Background(), "notes", "us"); err == nil {
		t.Fatal("incomplete AI success")
	}
}

func TestCaptionStillUsesSharedConnection(t *testing.T) {
	ai := &CaptionService{apiKey: "test", httpClient: &http.Client{Transport: aiRoundTripper(func(r *http.Request) (*http.Response, error) {
		var request struct {
			MaxTokens int `json:"max_tokens"`
		}
		if err := json.NewDecoder(r.Body).Decode(&request); err != nil {
			t.Fatal(err)
		}
		if request.MaxTokens != 512 {
			t.Error("caption token budget changed")
		}
		return &http.Response{StatusCode: http.StatusOK, Body: io.NopCloser(strings.NewReader(`{"content":[{"text":"[\"One\",\"Two\",\"Three\"]"}]}`))}, nil
	})}}
	captions, err := ai.Generate(context.Background(), []string{"notes"}, "en")
	if err != nil || len(captions) != 3 || captions[0] != "One" {
		t.Fatalf("caption regression: %v, %v", captions, err)
	}
}

func TestExploreDatesRemainDistinctAndMissingDatesAreOmitted(t *testing.T) {
	initial := time.Date(2016, 5, 10, 18, 17, 10, 0, time.UTC)
	update := time.Date(2026, 11, 29, 12, 30, 45, 0, time.FixedZone("JST", 9*3600))
	svc := &ExplorationService{searcher: &spotSearcher{results: []scraper.SearchResult{
		{Rank: 1, AppInfo: scraper.AppInfo{ReleaseDate: initial, CurrentVersionReleaseDate: update, RatingCount: 0, RatingCountAvailable: true}},
		{Rank: 2, AppInfo: scraper.AppInfo{ReleaseDate: initial}},
		{Rank: 3, AppInfo: scraper.AppInfo{}},
	}}, hints: func(context.Context, string, string) ([]scraper.KeywordSuggestion, error) { return nil, nil }}
	result, err := svc.Explore(context.Background(), "notes", "jp")
	if err != nil {
		t.Fatal(err)
	}
	data, err := json.Marshal(result)
	if err != nil {
		t.Fatal(err)
	}
	var wire struct {
		Results []map[string]any `json:"results"`
	}
	if err := json.Unmarshal(data, &wire); err != nil {
		t.Fatal(err)
	}
	if wire.Results[0]["release_date"] != "2016-05-10T18:17:10Z" || wire.Results[0]["current_version_release_date"] != "2026-11-29T03:30:45Z" {
		t.Fatalf("date provenance changed: %s", data)
	}
	if _, exists := wire.Results[1]["current_version_release_date"]; exists {
		t.Fatal("missing update date substituted with initial release")
	}
	for _, key := range []string{"release_date", "current_version_release_date"} {
		if _, exists := wire.Results[2][key]; exists {
			t.Fatalf("missing %s should be omitted: %s", key, data)
		}
	}
	if wire.Results[0]["rating_count_available"] != true || wire.Results[1]["rating_count_available"] != false {
		t.Fatalf("missing rating count confused with zero: %s", data)
	}
}
