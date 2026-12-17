# fdm in Go

Go has no DI container and no hidden state, so the shape maps almost 1:1.

## Layout

```
signup/
  verification.go        domain: pure
  verification_test.go   unit tests, no mocks
  repository.go          IO: translation only
  handler.go             edge
```

## Result type

Return `(Verification, []ValidationError)`. Keep `error` for IO and parse failures only.

## Domain

```go
type CreateInput struct {
    Email      string
    TenantID   string
    TTLMinutes int
    Now        time.Time // the edge reads the clock
    ID, Code   string    // the edge generates these
}

func Create(in CreateInput) (Verification, []ValidationError) {
    var errs []ValidationError
    if in.Email == "" {
        errs = append(errs, ValidationError{"email", "required"})
    } else if !emailRe.MatchString(in.Email) {
        errs = append(errs, ValidationError{"email", "invalid"})
    }
    if len(errs) > 0 {
        return Verification{}, errs
    }
    ttl := in.TTLMinutes
    if ttl <= 0 {
        ttl = 10
    }
    return Verification{ID: in.ID, TenantID: in.TenantID, Email: in.Email, Code: in.Code,
        Status: StatusPending, ExpiresAt: in.Now.Add(time.Duration(ttl) * time.Minute)}, nil
}
```

## Edge

```go
func HandleVerify(repo *DynamoRepo, mail *Mailer) http.HandlerFunc {
    return func(w http.ResponseWriter, r *http.Request) {
        var body verifyRequest
        if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
            writeError(w, 400, "invalid JSON")
            return
        }
        v, errs := Create(CreateInput{Email: body.Email, TenantID: chi.URLParam(r, "tenantId"),
            Now: time.Now(), ID: uuid.NewString(), Code: sixDigits()})
        if errs != nil {
            writeValidation(w, errs)
            return
        }
        if err := repo.Save(r.Context(), v); err != nil {
            writeError(w, 500, "save failed")
            return
        }
        if err := mail.Send(r.Context(), v); err != nil {
            writeError(w, 502, "email failed")
            return
        }
        writeJSON(w, 200, map[string]string{"verificationId": v.ID})
    }
}
```

## Unit test

```go
var t0 = time.Unix(1700000000, 0)

func TestCreateRejectsMissingEmail(t *testing.T) {
    _, errs := Create(CreateInput{TenantID: "t1", Now: t0, ID: "id1", Code: "123456"})
    assert.Equal(t, []ValidationError{{"email", "required"}}, errs)
}

func TestCreateDefaultsTTLToTenMinutes(t *testing.T) {
    v, _ := Create(CreateInput{Email: "a@b.co", Now: t0, ID: "id1", Code: "123456"})
    assert.Equal(t, t0.Add(10*time.Minute), v.ExpiresAt)
}
```

Run `go test ./signup/...`.

## Rules for Go

- The domain package imports the standard library only. No `database/sql`, `net/http`, `os`, `log` or AWS SDK.
- The domain may use the `time.Time` type. It does not call `time.Now()`.
- Do not define an interface only so a test can swap the implementation. A concrete repository type at the edge is fine.
- `testify/mock`, `gomock` and `mockery` do not appear in domain tests.
