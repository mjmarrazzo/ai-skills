package validate

import (
	"errors"

	"example.com/authz/internal/model"
)

var ErrTenantRequired = errors.New("tenant id is required")
var ErrNoRoles = errors.New("at least one role is required")
var ErrNoScopes = errors.New("api key must have at least one scope")

func UserAccess(ua model.UserAccess) error {
	if ua.TenantID == "" {
		return ErrTenantRequired
	}
	if len(ua.Roles) == 0 {
		return ErrNoRoles
	}
	return nil
}

func APIKey(k model.APIKey) error {
	if len(k.Scopes) == 0 {
		return ErrNoScopes
	}
	return nil
}
