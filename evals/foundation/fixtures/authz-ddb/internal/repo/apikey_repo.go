package repo

import (
	"context"
	"time"

	"example.com/authz/internal/model"
)

type APIKeyRepo struct{ db DynamoAPI }

// table: api_keys (pk id); GSI hashed-key-index (hashedKey); GSI tenant-index (tenantId, createdAt)
func (r APIKeyRepo) GetByHash(ctx context.Context, hash string) (model.APIKey, error) {
	return queryOne[model.APIKey](ctx, r.db, "api_keys", "hashed-key-index", "hashedKey", hash)
}
func (r APIKeyRepo) ListByTenant(ctx context.Context, tenantID string) ([]model.APIKey, error) {
	return queryAll[model.APIKey](ctx, r.db, "api_keys", "tenant-index", "tenantId", tenantID)
}
func (r APIKeyRepo) Put(ctx context.Context, k model.APIKey) error { return putItem(ctx, r.db, "api_keys", k) }
func (r APIKeyRepo) Revoke(ctx context.Context, id string, at time.Time) error {
	return updateAttr(ctx, r.db, "api_keys", "id", id, "revokedAt", at)
}
