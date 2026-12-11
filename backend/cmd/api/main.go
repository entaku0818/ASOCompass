package main

import (
	"context"
	"fmt"
	"log"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/entaku0818/aso-compass/backend/internal/handler"
	appMiddleware "github.com/entaku0818/aso-compass/backend/internal/middleware"
	"github.com/entaku0818/aso-compass/backend/internal/repository"
	"github.com/entaku0818/aso-compass/backend/internal/service"
	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"
	"github.com/go-chi/cors"
	"github.com/jackc/pgx/v5/pgxpool"
)

func connectWithRetry(ctx context.Context, dbURL string, maxRetries int, retryDelay time.Duration) (*pgxpool.Pool, error) {
	var pool *pgxpool.Pool
	var err error

	for i := 0; i < maxRetries; i++ {
		pool, err = pgxpool.New(ctx, dbURL)
		if err != nil {
			log.Printf("Attempt %d/%d: Failed to create pool: %v", i+1, maxRetries, err)
			time.Sleep(retryDelay)
			continue
		}

		// Try to ping the database
		if pingErr := pool.Ping(ctx); pingErr != nil {
			log.Printf("Attempt %d/%d: Failed to ping database: %v", i+1, maxRetries, pingErr)
			pool.Close()
			time.Sleep(retryDelay)
			continue
		}

		log.Println("Connected to database")
		return pool, nil
	}

	if err == nil {
		err = fmt.Errorf("failed to connect after %d retries", maxRetries)
	}
	return nil, err
}

func main() {
	ctx := context.Background()

	// Database connection
	dbURL := os.Getenv("DATABASE_URL")
	if dbURL == "" {
		dbURL = "postgres://aso:aso_password@localhost:5432/aso_tool?sslmode=disable"
	}

	// Connect with retry (10 retries, 5 second delay = 50 seconds max)
	// Cloud SQL should be pre-started by CI/CD workflow
	pool, err := connectWithRetry(ctx, dbURL, 10, 5*time.Second)
	if err != nil {
		log.Fatalf("Unable to connect to database after retries: %v", err)
	}
	defer pool.Close()

	// Initialize layers
	// Auth
	userRepo := repository.NewUserRepository(pool)
	authService := service.NewAuthService(userRepo)
	authMiddleware := appMiddleware.NewAuthMiddleware(authService)
	authHandler := handler.NewAuthHandler(authService)

	appRepo := repository.NewAppRepository(pool)
	appService := service.NewAppServiceWithBilling(appRepo, userRepo)
	appHandler := handler.NewAppHandler(appService)

	trackedKeywordRepo := repository.NewTrackedKeywordRepository(pool)
	trackedKeywordService := service.NewTrackedKeywordService(trackedKeywordRepo)
	trackedKeywordHandler := handler.NewTrackedKeywordHandler(trackedKeywordService)

	keywordRepo := repository.NewKeywordRepository(pool)
	keywordService := service.NewKeywordServiceWithBilling(keywordRepo, appRepo, trackedKeywordRepo, userRepo)

	rankingRepo := repository.NewRankingRepository(pool)
	rankingService := service.NewRankingService(rankingRepo)
	rankingHandler := handler.NewRankingHandler(rankingService)

	reviewRepo := repository.NewReviewRepository(pool)
	reviewService := service.NewReviewService(reviewRepo)
	reviewHandler := handler.NewReviewHandler(reviewService)

	scraperService := service.NewScraperServiceWithTracking(keywordRepo, rankingRepo, reviewRepo, appRepo, trackedKeywordRepo)
	scraperHandler := handler.NewScraperHandler(scraperService)

	competitorRepo := repository.NewCompetitorRepository(pool)
	competitorService := service.NewCompetitorService(competitorRepo, keywordRepo)
	competitorHandler := handler.NewCompetitorHandler(competitorService, userRepo)

	keywordHandler := handler.NewKeywordHandler(keywordService, rankingService, competitorService, userRepo)

	screenshotRepo := repository.NewScreenshotRepository(pool)
	screenshotService := service.NewScreenshotService(screenshotRepo)
	screenshotHandler := handler.NewScreenshotHandler(screenshotService)

	// Analytics
	ascCredentialsRepo := repository.NewASCCredentialsRepository(pool)
	analyticsRepo := repository.NewAnalyticsRepository(pool)
	appVersionRepo := repository.NewAppVersionRepository(pool)
	searchKeywordRepo := repository.NewSearchKeywordReportRepository(pool)
	analyticsService := service.NewAnalyticsService(
		ascCredentialsRepo, analyticsRepo, appVersionRepo,
		rankingRepo, reviewRepo, appRepo, searchKeywordRepo,
	)
	analyticsHandler := handler.NewAnalyticsHandler(analyticsService)

	// Search Ads / keyword popularity
	searchAdsCredRepo := repository.NewSearchAdsCredentialsRepository(pool)
	keywordPopularityService := service.NewKeywordPopularityService(searchAdsCredRepo, keywordRepo, appRepo)
	keywordPopularityHandler := handler.NewKeywordPopularityHandler(keywordPopularityService, userRepo)

	// Billing
	billingService := service.NewBillingService(userRepo)
	billingHandler := handler.NewBillingHandler(billingService)

	// Templates
	templateRepo := repository.NewTemplateRepository(pool)
	templateService := service.NewTemplateService(templateRepo)
	templateHandler := handler.NewTemplateHandler(templateService)

	// AI Caption
	captionService := service.NewCaptionService()
	captionHandler := handler.NewCaptionHandler(captionService, userRepo)

	// Translation
	translationService := service.NewTranslationService()
	translationHandler := handler.NewTranslationHandler(translationService)

	// License keys (macOS app)
	licenseRepo := repository.NewLicenseRepository(pool)
	licenseService := service.NewLicenseService(licenseRepo, userRepo, authService)
	licenseHandler := handler.NewLicenseHandler(licenseService)
	billingService.SetLicenseService(licenseService)

	// App metadata versions
	metadataRepo := repository.NewMetadataRepository(pool)
	metadataService := service.NewMetadataService(metadataRepo)
	metadataHandler := handler.NewMetadataHandler(metadataService)

	// ASO Advice

	// Public service
	popularKeywordsService := service.NewPopularKeywordsService(trackedKeywordRepo)
	storeRankingRepo := repository.NewStoreRankingRepository(pool)
	appRankingService := service.NewAppRankingService(storeRankingRepo)
	keywordCacheRepo := repository.NewPublicKeywordCacheRepository(pool)
	publicHandler := handler.NewPublicHandler(popularKeywordsService, appRankingService, keywordCacheRepo)
	explorationHandler := handler.NewExplorationHandler(service.NewExplorationService(captionService))

	// Router setup
	r := chi.NewRouter()
	r.Use(middleware.Logger)
	r.Use(middleware.Recoverer)
	r.Use(middleware.RequestID)
	r.Use(middleware.RealIP)
	r.Use(middleware.Timeout(60 * time.Second))
	r.Use(cors.Handler(cors.Options{
		AllowedOrigins:   []string{"*"},
		AllowedMethods:   []string{"GET", "POST", "PUT", "DELETE", "OPTIONS"},
		AllowedHeaders:   []string{"Accept", "Authorization", "Content-Type", "X-CSRF-Token"},
		ExposedHeaders:   []string{"Link"},
		AllowCredentials: false,
		MaxAge:           300,
	}))

	// Health check with DB status
	r.Get("/health", func(w http.ResponseWriter, req *http.Request) {
		dbStatus := "ok"
		if err := pool.Ping(req.Context()); err != nil {
			dbStatus = "error: " + err.Error()
		}

		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte(`{"status":"ok","database":"` + dbStatus + `"}`))
	})

	// API routes
	r.Route("/api", func(r chi.Router) {
		// Public routes
		r.Post("/auth/login", authHandler.Login)
		r.Post("/auth/register", authHandler.Register)
		r.Post("/licenses/activate", licenseHandler.Activate)
		r.Post("/licenses/checkout", licenseHandler.CreateCheckout)

		// Stripe webhook — public but signature-verified
		r.Post("/billing/webhook", billingHandler.Webhook)

		// Public API - no authentication required
		r.Route("/public", func(r chi.Router) {
			r.Get("/keyword-explore", explorationHandler.Explore)
			r.Post("/keyword-ideas", explorationHandler.Ideas)
			r.Get("/popular-keywords", publicHandler.GetPopularKeywords)
			r.Get("/keyword-suggestions", publicHandler.GetKeywordSuggestions)
			r.Get("/keyword-search", publicHandler.GetKeywordCache)
			r.Get("/app-rankings", publicHandler.GetAppRanking)
			r.Get("/app-ranking-trend", publicHandler.GetAppRankingTrend)
			r.Get("/app-ranking-countries", publicHandler.GetAppRankingCountries)
		})

		// Protected routes (require authentication)
		r.Group(func(r chi.Router) {
			r.Use(authMiddleware.Verify)

			// Auth routes
			r.Get("/auth/me", authHandler.Me)

			// Billing
			r.Post("/billing/checkout", billingHandler.CreateCheckout)

			// License keys
			r.Get("/licenses/me", licenseHandler.GetMyLicense)
			r.With(authMiddleware.RequireAdmin).Post("/licenses/generate", licenseHandler.Generate)
			r.With(authMiddleware.RequireAdmin).Get("/admin/licenses", licenseHandler.ListAll)

			// Admin-only routes
			r.With(authMiddleware.RequireAdmin).Post("/users", authHandler.CreateUser)

			r.Route("/apps", func(r chi.Router) {
				r.Get("/", appHandler.List)
				r.Post("/", appHandler.Create)
				r.Get("/{id}", appHandler.Get)
				r.Put("/{id}", appHandler.Update)
				r.Delete("/{id}", appHandler.Delete)

				// Nested routes for app-specific resources
				r.Route("/{appID}/keywords", func(r chi.Router) {
					r.Get("/", keywordHandler.ListByApp)
					r.Post("/", keywordHandler.Create)
					r.Post("/import", keywordHandler.Import)
					r.Get("/export.csv", keywordHandler.ExportCSV)
					r.Get("/ranks", rankingHandler.GetAllKeywordRanks)
					r.Get("/rising", rankingHandler.GetRisingKeywords)
					r.Get("/{keywordID}", keywordHandler.Get)
					r.Delete("/{keywordID}", keywordHandler.Delete)
					r.Get("/{keywordID}/rankings", rankingHandler.ListByKeyword)
					r.Get("/{keywordID}/rankings/latest", rankingHandler.GetLatest)
				})

				r.Route("/{appID}/rankings", func(r chi.Router) {
					r.Get("/", rankingHandler.ListByApp)
				})

				r.Route("/{appID}/reviews", func(r chi.Router) {
					r.Get("/", reviewHandler.ListByApp)
					r.Post("/", reviewHandler.Create)
					r.Get("/stats", reviewHandler.GetStats)
					r.Get("/{reviewID}", reviewHandler.Get)
					r.Delete("/{reviewID}", reviewHandler.Delete)
				})

				r.Route("/{appID}/competitors", func(r chi.Router) {
					r.Get("/", competitorHandler.List)
					r.Post("/", competitorHandler.Create)
					r.Get("/keyword-gap", competitorHandler.GetKeywordGap)
					r.Get("/{competitorID}", competitorHandler.Get)
					r.Delete("/{competitorID}", competitorHandler.Delete)
					r.Post("/update-rankings", competitorHandler.UpdateRankings)
				})

				r.Post("/{appID}/captions/generate", captionHandler.Generate)

				r.Route("/{appID}/screenshots", func(r chi.Router) {
					r.Get("/", screenshotHandler.List)
					r.Post("/", screenshotHandler.Create)
					r.Post("/reorder", screenshotHandler.Reorder)
					r.Post("/generate", screenshotHandler.Generate)
					r.Get("/{screenshotID}", screenshotHandler.Get)
					r.Put("/{screenshotID}", screenshotHandler.Update)
					r.Delete("/{screenshotID}", screenshotHandler.Delete)
				})

				// App metadata versions
				r.Route("/{appID}/metadata", func(r chi.Router) {
					r.Get("/", metadataHandler.List)
					r.Put("/", metadataHandler.Upsert)
					r.Delete("/{metadataID}", metadataHandler.Delete)
				})

				// App Store Connect credentials
				r.Route("/{appID}/asc-credentials", func(r chi.Router) {
					r.Post("/", analyticsHandler.SetCredentials)
					r.Get("/", analyticsHandler.GetCredentials)
					r.Delete("/", analyticsHandler.DeleteCredentials)
					r.Post("/validate", analyticsHandler.ValidateCredentials)
				})

				// Search Ads credentials
				r.Route("/{appID}/search-ads-credentials", func(r chi.Router) {
					r.Post("/", keywordPopularityHandler.SetCredentials)
					r.Get("/", keywordPopularityHandler.GetCredentials)
					r.Delete("/", keywordPopularityHandler.DeleteCredentials)
				})

				// Keyword popularity
				r.Post("/{appID}/keywords/refresh-popularity", keywordPopularityHandler.RefreshScores)
				r.Get("/{appID}/keywords/suggestions", keywordPopularityHandler.GetSuggestions)
				r.Get("/{appID}/keywords/competitor-suggestions", keywordPopularityHandler.GetCompetitorSuggestions)

				// Analytics
				r.Route("/{appID}/analytics", func(r chi.Router) {
					r.Get("/", analyticsHandler.GetAnalytics)
					r.Get("/correlation", analyticsHandler.GetAnalyticsWithCorrelation)
					r.Get("/summary", analyticsHandler.GetSummary)
					r.Post("/fetch", analyticsHandler.TriggerFetch)
					r.Get("/search-keywords", analyticsHandler.GetSearchKeywords)
					r.Post("/search-keywords/fetch", analyticsHandler.FetchSearchKeywords)
					r.Post("/search-keywords/poll", analyticsHandler.PollSearchKeywords)
				})

				r.Get("/{appID}/keywords/{keywordID}/comparison", competitorHandler.GetComparison)
			})

			// Templates
			r.Get("/templates", templateHandler.List)

			// Translation
			r.Post("/keywords/translate", translationHandler.Translate)

			// Rankings endpoint for creating new rankings
			r.Post("/rankings", rankingHandler.Create)

			// Scraper endpoints
			r.Route("/scraper", func(r chi.Router) {
				r.Get("/app-info", scraperHandler.FetchAppInfo)
				r.Get("/search", scraperHandler.SearchApps)
				r.Get("/keyword-suggestions", scraperHandler.KeywordSuggestions)
				r.Post("/trigger", scraperHandler.TriggerAllUpdates)
			})

			r.Get("/apps/{appID}/keyword-search-results", trackedKeywordHandler.ListAppSearchResults)

			// App-specific scraper actions
			r.Post("/apps/{appID}/scrape/rankings", scraperHandler.UpdateRankings)
			r.Post("/apps/{appID}/scrape/reviews", scraperHandler.FetchReviews)

			// Tracked keywords endpoints
			r.Route("/tracked-keywords", func(r chi.Router) {
				r.Get("/", trackedKeywordHandler.List)
				r.Post("/trigger", scraperHandler.UpdateTrackedKeywords)
				r.Get("/{id}", trackedKeywordHandler.Get)
				r.Get("/{id}/results", trackedKeywordHandler.GetSearchResults)
				r.Post("/{id}/trigger", scraperHandler.UpdateSingleTrackedKeyword)
			})
		})
	})

	// Server setup
	port := os.Getenv("PORT")
	if port == "" {
		port = "8080"
	}

	srv := &http.Server{
		Addr:         ":" + port,
		Handler:      r,
		ReadTimeout:  15 * time.Second,
		WriteTimeout: 15 * time.Second,
		IdleTimeout:  60 * time.Second,
	}

	// Graceful shutdown
	go func() {
		log.Printf("Server starting on port %s", port)
		if err := srv.ListenAndServe(); err != nil && err != http.ErrServerClosed {
			log.Fatalf("Server error: %v", err)
		}
	}()

	quit := make(chan os.Signal, 1)
	signal.Notify(quit, syscall.SIGINT, syscall.SIGTERM)
	<-quit

	log.Println("Shutting down server...")

	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()

	if err := srv.Shutdown(ctx); err != nil {
		log.Fatalf("Server forced to shutdown: %v", err)
	}

	log.Println("Server exited")
}
