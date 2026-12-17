# fdm in Java and Kotlin with Spring

Spring's `@Service` plus `@Autowired` style mixes IO and logic. In fdm the domain does not know Spring exists.

## Layout

```
signup/domain/EmailVerification.java     domain: final class, static methods, no annotations
signup/domain/CreateResult.java          sealed result type
signup/web/SignupController.java         edge
signup/infra/VerificationRepository.java IO: translation only
```

## Result type

```java
public sealed interface CreateResult {
    record Success(Verification entity) implements CreateResult {}
    record Failure(List<ValidationError> errors) implements CreateResult {}
}
```

In Kotlin, use a `sealed interface` with `data class` variants and `when`.

## Domain

```java
public final class EmailVerification {
    private EmailVerification() {}

    public static CreateResult create(CreateInput in) {
        var errors = new ArrayList<ValidationError>();
        if (in.email() == null || in.email().isBlank()) {
            errors.add(new ValidationError("email", "required"));
        } else if (!EMAIL.matcher(in.email()).matches()) {
            errors.add(new ValidationError("email", "invalid"));
        }
        if (!errors.isEmpty()) return new CreateResult.Failure(errors);
        int ttl = in.ttlMinutes() > 0 ? in.ttlMinutes() : 10;
        return new CreateResult.Success(new Verification(
            in.id(), in.tenantId(), in.email(), in.code(), Status.PENDING, in.now().plusSeconds(ttl * 60L)));
    }
}
```

`CreateInput` is a record. `now` is an `Instant` value. `id` and `code` are strings. The edge produces all three.

## Edge

```java
@PostMapping("/verify")
public ResponseEntity<?> verify(@PathVariable String tenantId, @RequestBody VerifyRequest body) {
    var result = EmailVerification.create(new CreateInput(
        body.email(), tenantId, 0, clock.instant(), UUID.randomUUID().toString(), codes.next()));
    return switch (result) {
        case CreateResult.Failure f -> ResponseEntity.badRequest().body(new Violations(f.errors()));
        case CreateResult.Success s -> {
            repo.save(s.entity());
            mailer.send(s.entity());
            yield ResponseEntity.ok(new VerifyResponse(s.entity().id()));
        }
    };
}
```

## Unit test

```java
@Test
void rejectsMissingEmail() {
    var result = EmailVerification.create(new CreateInput("", "t1", 10, T0, "id1", "123456"));
    assertThat(result).isEqualTo(new CreateResult.Failure(List.of(new ValidationError("email", "required"))));
}
```

Plain JUnit 5 and AssertJ. No `@SpringBootTest`, `@MockBean`, `@Mock`, Mockito or MockK.

## Rules for Spring

- The domain package imports nothing from `org.springframework`, `jakarta.persistence` or an AWS SDK.
- A JPA `@Entity` is a storage object. The repository maps it to a domain record. Domain functions never receive an `@Entity`.
- An existing `@Service` that mixes repositories and logic: extract one pure static method at a time. The service shrinks into the edge, or the controller calls the domain directly.
- `@Transactional` belongs on the edge, never on domain code.
- The e2e tests live in the service's REST Assured project (`references/e2e.md`).
