package model

import "time"

const PlatformTenantID = "__platform__"

type Tenant struct {
	ID           string    `dynamodbav:"id"`
	Name         string    `dynamodbav:"name"`
	Status       string    `dynamodbav:"status"` // active | suspended
	IdPClientIDs []string  `dynamodbav:"idpClientIds,omitempty"`
	CreatedAt    time.Time `dynamodbav:"createdAt"`
}

type APIKey struct {
	ID        string     `dynamodbav:"id"`
	HashedKey string     `dynamodbav:"hashedKey"`
	TenantID  string     `dynamodbav:"tenantId,omitempty"` // empty for platform keys
	Name      string     `dynamodbav:"name"`
	Scopes    []string   `dynamodbav:"scopes,omitempty"`
	CreatedAt time.Time  `dynamodbav:"createdAt"`
	RevokedAt *time.Time `dynamodbav:"revokedAt,omitempty"`
}

type Service struct {
	ID          string   `dynamodbav:"id"`
	Name        string   `dynamodbav:"name"`
	Permissions []string `dynamodbav:"permissions,omitempty"`
}

type UserAccess struct {
	UserID    string    `dynamodbav:"userId"`
	TenantID  string    `dynamodbav:"tenantId,omitempty"`
	Roles     []string  `dynamodbav:"roles,omitempty"`
	GrantedAt time.Time `dynamodbav:"grantedAt"`
}
