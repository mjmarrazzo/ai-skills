package auth

import (
	"context"
	"errors"
	"slices"

	"example.com/authz/internal/model"
	"example.com/authz/internal/repo"
)

var ErrRevoked = errors.New("key revoked")
var ErrSuspended = errors.New("tenant suspended")
var ErrForbidden = errors.New("forbidden")

type Resolver struct {
	Keys    repo.APIKeyRepo
	Tenants repo.TenantRepo
	Access  repo.UserAccessRepo
	Svcs    repo.ServiceRepo
}

// Hot path: called on every API-key request.
func (r Resolver) ResolveAPIKey(ctx context.Context, hash, requiredScope string) (model.Tenant, error) {
	k, err := r.Keys.GetByHash(ctx, hash)
	if err != nil {
		return model.Tenant{}, err
	}
	if k.RevokedAt != nil {
		return model.Tenant{}, ErrRevoked
	}
	tenantID := k.TenantID
	if tenantID == "" {
		tenantID = model.PlatformTenantID // platform keys resolve the platform tenant row
	}
	t, err := r.Tenants.Get(ctx, tenantID)
	if err != nil {
		return model.Tenant{}, err
	}
	if t.Status == "suspended" {
		return model.Tenant{}, ErrSuspended
	}
	if !slices.Contains(k.Scopes, requiredScope) {
		return model.Tenant{}, ErrForbidden
	}
	return t, nil
}

// Hot path: called on every user-token request.
func (r Resolver) ResolveUser(ctx context.Context, userID, idpClientID, serviceID, perm string) (model.UserAccess, error) {
	t, err := r.Tenants.FindByIdPClientID(ctx, idpClientID)
	if err != nil {
		return model.UserAccess{}, err
	}
	ua, err := r.Access.Get(ctx, userID, t.ID)
	if err != nil {
		return model.UserAccess{}, err
	}
	svc, err := r.Svcs.Get(ctx, serviceID)
	if err != nil {
		return model.UserAccess{}, err
	}
	if !slices.Contains(svc.Permissions, perm) {
		return model.UserAccess{}, ErrForbidden
	}
	return ua, nil
}
