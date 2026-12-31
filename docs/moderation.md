# Listing moderation

New submissions via `POST /api/trust/listings` are stored with `status=pending` and a `listing_submissions` row in `pending_moderation`. Pending listings stay noindex until published.

## Approve / publish

```http
POST /api/admin/listings/{slug}/publish
Authorization: Bearer $ADMIN_TOKEN
```

Sets `listings.status = 'published'` and marks matching submissions `approved`.

Set `ADMIN_TOKEN` on the Worker (Wrangler secret). Without it, the endpoint returns 401.

## Recheck

```http
POST /api/trust/listings/{slug}/recheck
```

Optional `Authorization: Bearer $RECHECK_TOKEN`. IP rate limits always apply.

## Disputes

Listing pages expose a dispute form (`POST /api/trust/disputes`). Disputes are stored privately; no email is sent at launch.
