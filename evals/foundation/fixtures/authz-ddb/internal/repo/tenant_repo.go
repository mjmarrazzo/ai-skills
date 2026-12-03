package repo

import (
	"context"

	"example.com/authz/internal/model"
)

type TenantRepo struct{ db DynamoAPI }

// table: tenants (pk id); GSI idp-client-index on idpClientIds is not possible on a list,
// so FindByIdPClientID scans. Called by the user-token path.
func (r TenantRepo) Get(ctx context.Context, id string) (model.Tenant, error) { return getItem[model.Tenant](ctx, r.db, "tenants", "id", id) }
func (r TenantRepo) Put(ctx context.Context, t model.Tenant) error            { return putItem(ctx, r.db, "tenants", t) }
func (r TenantRepo) FindByIdPClientID(ctx context.Context, clientID string) (model.Tenant, error) {
	return scanOne[model.Tenant](ctx, r.db, "tenants", "contains(idpClientIds, :c)", clientID)
}
