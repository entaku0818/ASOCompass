package repository

import (
	"errors"
	"fmt"
	"testing"

	"github.com/entaku0818/aso-compass/backend/internal/model"
	"github.com/jackc/pgx/v5/pgconn"
)

func TestKeywordCreateErrorConstraintScope(t *testing.T) {
	duplicate := &pgconn.PgError{Code: "23505", ConstraintName: "keywords_app_id_keyword_country_key"}
	if !errors.Is(keywordCreateError(fmt.Errorf("insert: %w", duplicate)), model.ErrAlreadyExists) {
		t.Fatal("wrapped duplicate was not mapped")
	}
	for _, err := range []error{
		&pgconn.PgError{Code: "23505", ConstraintName: "keywords_pkey"},
		&pgconn.PgError{Code: "23503", ConstraintName: "keywords_app_id_keyword_country_key"},
		errors.New("connection failed"),
	} {
		if keywordCreateError(err) != err {
			t.Fatalf("unrelated error mapped: %v", err)
		}
	}
}
