package handler

import (
	"context"
	"encoding/json"
	"io"
	"log"
	"net/http"
	"strings"
	"sync"
	"time"
	"unicode/utf8"

	"github.com/entaku0818/aso-compass/backend/internal/service"
)

type explorationService interface {
	Explore(context.Context, string, string) (*service.Exploration, error)
	Ideas(context.Context, string, string) (*service.KeywordIdeas, error)
	IsConfigured() bool
}

// A bounded instance-wide quota also limits paid AI calls without trusting client IP headers.
// It is intentionally not a cross-instance/global billing limit.
type explorationQuota struct {
	mu    sync.Mutex
	since time.Time
	count int
	limit int
}

func (q *explorationQuota) allow() bool {
	q.mu.Lock()
	defer q.mu.Unlock()
	if time.Since(q.since) >= time.Minute {
		q.since, q.count = time.Now(), 0
	}
	if q.count >= q.limit {
		return false
	}
	q.count++
	return true
}

type ExplorationHandler struct {
	service     explorationService
	searchQuota explorationQuota
	aiQuota     explorationQuota
	searchSlots chan struct{}
	aiSlots     chan struct{}
}

func NewExplorationHandler(svc explorationService) *ExplorationHandler {
	return &ExplorationHandler{service: svc, searchQuota: explorationQuota{limit: 60}, aiQuota: explorationQuota{limit: 6}, searchSlots: make(chan struct{}, 4), aiSlots: make(chan struct{}, 1)}
}

func explorationCountry(raw string) (string, bool) {
	country := strings.ToLower(strings.TrimSpace(raw))
	if country == "" {
		country = "jp"
	}
	switch country {
	case "jp", "us", "gb", "de", "fr", "cn", "kr":
		return country, true
	}
	return "", false
}

func acquireExploration(w http.ResponseWriter, quota *explorationQuota, slots chan struct{}) bool {
	if !quota.allow() {
		w.Header().Set("Retry-After", "60")
		respondError(w, http.StatusTooManyRequests, "時間をおいて再試行してください")
		return false
	}
	select {
	case slots <- struct{}{}:
		return true
	default:
		w.Header().Set("Retry-After", "5")
		respondError(w, http.StatusTooManyRequests, "ただいま混み合っています。再試行してください")
		return false
	}
}

func (h *ExplorationHandler) Explore(w http.ResponseWriter, r *http.Request) {
	term := strings.TrimSpace(r.URL.Query().Get("term"))
	country, ok := explorationCountry(r.URL.Query().Get("country"))
	if !ok || !utf8.ValidString(term) || utf8.RuneCountInString(term) < 1 || utf8.RuneCountInString(term) > 100 {
		respondError(w, http.StatusBadRequest, "1〜100文字のキーワードと対応する国を指定してください")
		return
	}
	platform := strings.ToLower(strings.TrimSpace(r.URL.Query().Get("platform")))
	if platform == "" {
		platform = "ios"
	}
	if platform != "ios" && platform != "android" {
		respondError(w, http.StatusBadRequest, "対応するストアを指定してください")
		return
	}
	if !acquireExploration(w, &h.searchQuota, h.searchSlots) {
		return
	}
	defer func() { <-h.searchSlots }()
	ctx, cancel := context.WithTimeout(r.Context(), 25*time.Second)
	defer cancel()
	var result *service.Exploration
	var err error
	if multi, ok := h.service.(interface {
		ExplorePlatform(context.Context, string, string, string) (*service.Exploration, error)
	}); ok {
		result, err = multi.ExplorePlatform(ctx, term, country, platform)
	} else if platform == "ios" {
		result, err = h.service.Explore(ctx, term, country)
	} else {
		respondError(w, http.StatusServiceUnavailable, "このストアは現在利用できません")
		return
	}
	if err != nil {
		log.Printf("keyword exploration failed: %v", err)
		respondError(w, http.StatusBadGateway, "検索結果は未取得です。ストア検索の取得に失敗しました。再試行してください")
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	respondJSON(w, http.StatusOK, result)
}

func (h *ExplorationHandler) Ideas(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, 8192)
	var request struct {
		Purpose string `json:"purpose"`
		Country string `json:"country"`
	}
	decoder := json.NewDecoder(r.Body)
	if err := decoder.Decode(&request); err != nil {
		respondError(w, http.StatusBadRequest, "invalid request body")
		return
	}
	if err := decoder.Decode(&struct{}{}); err != io.EOF {
		respondError(w, http.StatusBadRequest, "invalid request body")
		return
	}
	purpose := strings.TrimSpace(request.Purpose)
	country, ok := explorationCountry(request.Country)
	if !ok || !utf8.ValidString(purpose) || utf8.RuneCountInString(purpose) < 2 || utf8.RuneCountInString(purpose) > 1000 {
		respondError(w, http.StatusBadRequest, "2〜1000文字の用途・困りごとと対応する国を指定してください")
		return
	}
	if !h.service.IsConfigured() {
		respondError(w, http.StatusServiceUnavailable, "AI提案は未取得です。AIサービスが設定されていません。キーワード検索は利用できます。")
		return
	}
	if !acquireExploration(w, &h.aiQuota, h.aiSlots) {
		return
	}
	defer func() { <-h.aiSlots }()
	ctx, cancel := context.WithTimeout(r.Context(), 35*time.Second)
	defer cancel()
	result, err := h.service.Ideas(ctx, purpose, country)
	if err != nil {
		log.Printf("keyword ideas failed: %v", err)
		respondError(w, http.StatusBadGateway, "AI提案は未取得です。生成に失敗しました。キーワード検索は利用できます。")
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	respondJSON(w, http.StatusOK, result)
}
