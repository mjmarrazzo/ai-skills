# fdm in Python

Use frozen dataclasses for entities and a `Success | Failure` union for the result. Use `match` to branch on it.

## Layout

```
signup/
  verification.py              domain: pure
  test_verification.py         unit tests, no mocks
  verification_repository.py   IO: translation only
  routes.py                    edge
```

## Domain

```python
@dataclass(frozen=True)
class Failure:
    errors: list[ValidationError]

@dataclass(frozen=True)
class Success:
    entity: Verification

def create(*, email: str, tenant_id: str, now: datetime, id: str, code: str,
           ttl_minutes: int = 10) -> Success | Failure:
    errors = []
    if not email:
        errors.append(ValidationError("email", "required"))
    elif not EMAIL.match(email):
        errors.append(ValidationError("email", "invalid"))
    if errors:
        return Failure(errors)
    return Success(Verification(id=id, tenant_id=tenant_id, email=email, code=code,
                                status="PENDING", expires_at=now + timedelta(minutes=ttl_minutes)))
```

## Edge (FastAPI)

```python
@router.post("/v1/tenants/{tenant_id}/signup/verify")
async def verify(tenant_id: str, body: VerifyRequest, repo: Repo = Depends(get_repo)):
    result = create(email=body.email, tenant_id=tenant_id,
                    now=datetime.now(UTC), id=str(uuid7()), code=six_digits())
    match result:
        case Failure(errors):
            raise HTTPException(400, {"violations": [asdict(e) for e in errors]})
        case Success(entity):
            await repo.save(entity)
            await send_verification_email(entity)
            return {"verificationId": entity.id}
```

Flask views, Django views and Lambda handlers take the same role as the path operation.

## Unit test

```python
def test_rejects_missing_email():
    result = create(email="", tenant_id="t1", now=T0, id="id1", code="123456")
    assert result == Failure([ValidationError("email", "required")])
```

Plain `pytest` and `assert`. No `unittest.mock`, `MagicMock`, `pytest-mock`, `monkeypatch` or `freezegun`.

## Rules for Python

- A domain module imports no `boto3`, `requests`, `httpx`, ORM, `logging` or `os`.
- A domain module does not call `datetime.now()`, `uuid4()` or `random`.
- `Depends` and other DI appear only at the edge.
- A Django model or SQLAlchemy model is a storage object. The repository maps it to a domain dataclass.
