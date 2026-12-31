# AIskimo Trust Index methodology (draft v0.1)

Pending CEO approval at PR review. Weights and labels below are the contract the
scoring engine implements.

## Security Score — S1–S7 (100 points)

| ID | Check | Weight |
|---|---|---:|
| S1 | HTTPS / TLS reachability | 10 |
| S2 | Security headers | 20 |
| S3 | Exposed secrets heuristics | 20 |
| S4 | Known vulnerability signals | 25 |
| S5 | MCP permissions / risky tools | 10 |
| S6 | Auth signals | 10 |
| S7 | Security contact (`security.txt` / disclosure) | 5 |

## Trust Score — T1–T6 (100 points)

| ID | Check | Weight |
|---|---|---:|
| T1 | Privacy policy | 20 |
| T2 | Terms of service | 15 |
| T3 | Third-party trackers | 20 |
| T4 | Company / identity signals | 20 |
| T5 | Public repository health | 15 |
| T6 | Domain age | 10 |

## Statuses

- **Pass** — full weight
- **Warn** — half weight
- **Fail** — zero weight (evidence of a problem)
- **Unknown** — could not complete the check (network/fetch failure). **Never** scored as Fail or half-credit Warn. Excluded from the points total; reduces coverage.
- **Skip** — check does not apply (e.g. MCP permissions on a non-MCP listing). Excluded from coverage and points.

## Coverage

`coverage = (pass + warn + fail) / (pass + warn + fail + unknown)` among applicable (non-skip) checks, as a percentage.

If coverage &lt; 60%, the listing shows **Insufficient evidence** instead of a numeric score.

## Combined labels (evaluate in order)

1. **Not checked** — no successful scan stored
2. **High concern** — a Fail on S3/S4/S5, or either pillar score &lt; 40 with coverage ≥ 60%
3. **Insufficient evidence** — coverage &lt; 60%
4. **Strong** — both pillar scores ≥ 80 and coverage ≥ 80%
5. **Good** — both pillar scores ≥ 65 and coverage ≥ 60%
6. **Caution** — otherwise

**Stale** is a flag (not a label): last successful check older than 30 days, or the latest attempt failed while an older success is shown.

## Honesty

Scores are automated evidence summaries — not a penetration test, certification, or insurance.
