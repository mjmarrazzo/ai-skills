package repo

import (
	"context"

	"example.com/authz/internal/model"
)

type UserAccessRepo struct{ db DynamoAPI }
type ServiceRepo struct{ db DynamoAPI }

// table: user_access (pk userId, sk tenantId)
func (r UserAccessRepo) Get(ctx context.Context, userID, tenantID string) (model.UserAccess, error) {
	return getItem2[model.UserAccess](ctx, r.db, "user_access", "userId", userID, "tenantId", tenantID)
}
func (r UserAccessRepo) ListByUser(ctx context.Context, userID string) ([]model.UserAccess, error) {
	return queryAll[model.UserAccess](ctx, r.db, "user_access", "", "userId", userID)
}
func (r UserAccessRepo) Put(ctx context.Context, ua model.UserAccess) error { return putItem(ctx, r.db, "user_access", ua) }

// table: services (pk id)
func (r ServiceRepo) Get(ctx context.Context, id string) (model.Service, error) { return getItem[model.Service](ctx, r.db, "services", "id", id) }
