# authz

Lambda authorizer for the platform API. Every request carries an API key or a user token;
the authorizer resolves the tenant and checks scopes. Storage is DynamoDB (one table per
entity). Admin endpoints (separate service, not in this repo) create keys and grant access.
