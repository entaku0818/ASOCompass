package scraper

import (
	"context"
	"fmt"
	"net/url"
	"regexp"
	"strings"
	"sync"
)

var googlePlayPackage = regexp.MustCompile(`^[A-Za-z][A-Za-z0-9_]*(\.[A-Za-z][A-Za-z0-9_]*)+$`)

// GooglePlayAppID accepts a package or a canonical Play details URL. Other URLs
// are rejected rather than fetched or silently treated as a search term.
func GooglePlayAppID(input string) (string, bool, error) {
	input = strings.TrimSpace(input)
	if googlePlayPackage.MatchString(input) {
		return input, true, nil
	}
	if strings.Contains(input, "://") || strings.HasPrefix(input, "play.google.com/") {
		if strings.HasPrefix(input, "play.google.com/") {
			input = "https://" + input
		}
		u, err := url.Parse(input)
		if err != nil || u.Scheme != "https" || u.Host != "play.google.com" || u.Path != "/store/apps/details" || u.User != nil {
			return "", true, fmt.Errorf("enter a valid Google Play details URL or package ID")
		}
		id := u.Query().Get("id")
		if !googlePlayPackage.MatchString(id) {
			return "", true, fmt.Errorf("invalid Google Play package ID")
		}
		return id, true, nil
	}
	return "", false, nil
}

// SearchAppsForAddition is separate from ranking searches: an addable candidate
// must have store metadata, and a package/URL must resolve to that exact app.
func (s *GooglePlayScraper) SearchAppsForAddition(ctx context.Context, input, country string, limit int) ([]SearchResult, error) {
	id, direct, err := GooglePlayAppID(input)
	if err != nil {
		return nil, err
	}
	if direct {
		app, err := s.GetAppInfo(ctx, id, country)
		if err != nil {
			return nil, err
		}
		if strings.TrimSpace(app.Name) == "" {
			return nil, fmt.Errorf("google play app metadata unavailable")
		}
		return []SearchResult{{Rank: 1, AppInfo: *app}}, nil
	}
	if limit <= 0 || limit > 20 {
		limit = 20
	}
	results, err := s.SearchKeyword(ctx, strings.TrimSpace(input), country, limit)
	if err != nil {
		return nil, err
	}
	var wg sync.WaitGroup
	slots := make(chan struct{}, 3)
	for i := range results {
		wg.Add(1)
		go func(i int) {
			defer wg.Done()
			select {
			case slots <- struct{}{}:
			case <-ctx.Done():
				return
			}
			defer func() { <-slots }()
			if app, e := s.GetAppInfo(ctx, results[i].AppInfo.BundleID, country); e == nil && strings.TrimSpace(app.Name) != "" {
				results[i].AppInfo = *app
			}
		}(i)
	}
	wg.Wait()
	valid := make([]SearchResult, 0, len(results))
	for _, r := range results {
		if strings.TrimSpace(r.AppInfo.Name) != "" {
			valid = append(valid, r)
		}
	}
	if len(results) > 0 && len(valid) == 0 {
		return nil, fmt.Errorf("google play app metadata unavailable; try the app's Play URL or package ID")
	}
	return valid, nil
}
