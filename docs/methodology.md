# AIskimo scoring methodology and badge rules

**DRAFT v0.1 — 31 Dec 2026. For CEO approval at PR review.** All weights, thresholds and response times below are proposals.

Publishing name: **AIskimo, an AI×CYBER product**. Public pages: `/methodology`, `/methodology/security-score`, `/methodology/trust-score`, `/methodology/changelog`.

## 1. Principles

- Every listing has two separate scores from 0 to 100. Higher means more positive evidence was found.
- Checks are passive. They read public websites, repositories, package metadata, vendor documents and published advisories. They don't log in, exploit systems, run intrusive tests or execute untrusted code.
- Unknown information is shown as **unknown**. It is never counted as a pass.
- A score describes the specific version or URL checked at the recorded time. It is not a certification and doesn't guarantee that a product is safe.
- Scores, labels and ranking can't be bought. Submitting a tool, displaying a badge or paying for a deeper review has no effect on scores.

## 2. How scores are calculated

For each check, record one result:

| Result | Value |
|---|---|
| Pass | 1 |
| Partial | 0.5 |
| Fail | 0 |
| Unknown | Not included in the score; reduces coverage |
| Not applicable | Excluded from both score and coverage, with a recorded reason |

- **Score** = 100 × sum of (weight × value for known applicable checks) ÷ sum of weights of known applicable checks. Round to the nearest whole number.
- **Coverage** = sum of weights of known applicable checks ÷ sum of weights of all applicable checks.
- If coverage is below **60%**, don't publish a numeric score. Show **Insufficient evidence**.
- Show both the score and its coverage everywhere, including JSON, Markdown, API and MCP responses.
- Use the same rules for AI tools, agents, MCP servers and skills. For hosted closed-source tools, use vendor documentation and passive public responses; closed source alone is not a failure.
- Store the methodology version with every scan. When the methodology changes, record it in the changelog and distinguish methodology changes from product changes in score history.

**Example, illustrative only:** a Security Score with all checks known, earning 70 of 100 weighted points, is 70 with 100% coverage. If 20 points of weight are unknown and the remaining checks earn 60 of their 80 points, the score is 75 with 80% coverage.

## 3. Security Score

What technical security can be observed?

| Check | What it measures | Pass / partial / fail | Evidence shown | Weight |
|---|---|---|---|---:|
| S1. Transport security | HTTPS, valid TLS certificate, secure redirects and supported TLS versions | Pass: valid HTTPS and HTTP redirects to HTTPS. Partial: minor issue such as a missing redirect. Fail: expired or invalid certificate, or sensitive data sent over plain HTTP. Not applicable only for a purely local tool with no network endpoint. | URL, certificate validity dates, TLS result, time checked | 10 |
| S2. Authentication and access control | Whether remote tools or services require authentication for protected actions | Pass: protected actions require documented authentication, or no protected remote action exists. Partial: authentication exists but scope is unclear. Fail: a publicly documented or passively observed protected action needs no authentication. | Documentation link, passive unauthenticated response status; never test with credentials | 20 |
| S3. Permissions and least privilege | Permissions, scopes, filesystem, shell and network access requested by the tool or skill | Pass: permissions are documented and limited to the stated function. Partial: broader permissions are documented with a plausible need, or documentation is incomplete. Fail: broad access such as unrestricted shell, filesystem or credential access without justification. | Requested permissions, short excerpt, source and reason | 20 |
| S4. Known vulnerabilities and malicious code | Known advisories affecting the checked version, including CISA KEV, OSV, CVE/NVD and GitHub advisories | Pass: no known unresolved advisory. Partial: unresolved low or medium advisory, or fixed versions exist only for non-critical issues. Fail: unresolved high or critical advisory, known exploited vulnerability, or confirmed malicious package. | Advisory ID and link, affected version, severity, fixed version, source licence | 25 |
| S5. Dependencies and release integrity | Dependency health, lockfiles, published provenance and release traceability | Pass: current release can be traced to source or publisher and uses maintained dependencies. Partial: some traceability is missing or a non-critical dependency is outdated. Fail: release can't be linked to the claimed publisher or contains a dependency identified as malicious. Unknown if a hosted product publishes no relevant information. | Package/version, commit, provenance record, dependency findings | 10 |
| S6. Maintenance | Recent maintenance appropriate to the product | Pass: release, security update or documented maintenance within 180 days. Partial: 181–365 days. Fail: archived, deprecated or no maintenance for more than 365 days. | Latest release or change date and source | 10 |
| S7. Web security configuration | Basic security headers on public web services | Pass: HSTS and appropriate security headers. Partial: some present. Fail: none of the checked protections. Not applicable for purely local tools. | Observed headers and URL | 5 |

Total: 100. For agent skills, run S3, S4, S5 and S6 on the pinned files; adapt S3 to instructions that override user intent, disclose secrets or send data unexpectedly.

## 4. Trust Score

What is known about the publisher and its handling of data?

| Check | What it measures | Pass / partial / fail | Evidence shown | Weight |
|---|---|---|---|---:|
| T1. Publisher identity | Whether the publisher can be linked to the website, domain, repository or package | Pass: identity is consistent across sources and at least one ownership link is verified. Partial: publisher is named but ownership isn't fully verified. Fail: conflicting identity or impersonation evidence. | Publisher name, domain, verification method and date | 20 |
| T2. Privacy policy | Existence and applicability of a privacy policy | Pass: current, accessible policy covers the product. Partial: generic or hard-to-find policy. Fail: no policy is available for a product that processes user data. | Policy URL, document date, retrieval time | 15 |
| T3. Data collection, retention and deletion | What data is collected, where it is stored, how long it is kept and how users delete it | Pass: all three are explained. Partial: only some are explained. Fail: policy states unrestricted or undefined retention without a deletion option. | Short excerpts and links to relevant sections | 20 |
| T4. Training and sharing | Whether user data is used for model training or shared with third parties, and what controls exist | Pass: practices are disclosed and the user has a documented control, or data isn't used for training. Partial: disclosure is incomplete or controls are limited. Fail: data is shared or used for training without a disclosed way to opt out or control it. | Excerpts, policy links, plan-specific differences | 20 |
| T5. Security and incident disclosure | Security contact, vulnerability reporting process and incident history disclosure | Pass: working published security contact or security.txt, plus a documented disclosure process. Partial: only a general contact. Fail: neither exists. A past incident does not itself fail this check if it was disclosed and addressed. | Contact or policy URL, public incident links | 15 |
| T6. Ownership and change transparency | Traceable ownership changes and changes to permissions or data policies | Pass: ownership and material changes are documented. Partial: ownership is clear but changes are poorly documented. Fail: unexplained ownership transfer accompanied by broader permissions or changed data practices. | Change history with dates and sources | 10 |

Total: 100.

Vendor statements are labelled **vendor-declared**. Independently observed results are labelled **observed by AIskimo**.

## 5. Thresholds and label tiers

Apply the first matching rule in this order:

| Order | Label | Rule |
|---|---|---|
| 1 | **Not checked** | No completed scan. |
| 2 | **High concern** | Confirmed malicious package or skill; unresolved known-exploited or critical vulnerability affecting the checked version; confirmed impersonation; or any available score below 40 where that score has at least 60% coverage. |
| 3 | **Insufficient evidence** | Security Score coverage or Trust Score coverage is below 60%. |
| 4 | **Strong** | Both scores are at least **80**, and both coverage figures are at least **80%**. |
| 5 | **Good** | Both scores are at least **65**, and both coverage figures are at least **60%**. |
| 6 | **Caution** | Any other completed listing. At least one score is between 40 and 64, or one score is below 65 while the other is higher. |

- **Stale** is an additional flag when a listing misses two scheduled scans. Keep the last score visible with its original date, and add "Stale — recheck overdue". Stale listings are excluded from `/checked`.
- **Curated `/checked` list:** only **Strong** and **Good** listings that are not stale.
- **Check before install:** `block` for **High concern**; `unknown` for **Not checked**, **Insufficient evidence** or stale data; `caution` for **Caution**; `pass` for **Strong** or **Good**. A pass remains advisory.
- The old agent network's provisional/established tiers are historical records and don't convert into Trust Index scores.

## 6. Re-scan cadence

| Trigger | Cadence |
|---|---|
| New listing or submission | Before the listing is published as checked |
| New advisory or malicious-package record affecting a listing | Match feeds hourly; queue affected listings immediately |
| Top 100 listings by human visits and agent calls | Daily |
| Next tier, roughly the top 1,000 | Every 3 days |
| All other listings and skills | Every 7 days |
| Privacy policies and terms | Weekly change detection |
| New version, changed skill commit, permission change, ownership change or correction request | Within 24 hours |
| Failed scan | Retry after 1 hour and 24 hours; retain the last successful result and show the failed attempt |

Every listing shows **Last checked** and **Last changed** separately.

## 7. Disputes and corrections

1. Each listing has a **Dispute or correct this result** link. Anyone can report an error; the maker must verify control of the product to publish a vendor response.
2. Ask for the listing URL, the check being disputed, an explanation, supporting evidence and an optional contact email. Don't accept secrets or exploit details in the public form.
3. Store the dispute and show a reference number and a private status page. **No email is sent at launch.**
4. If the disputed issue is a serious security or impersonation concern, suspend the badge while reviewing. An ordinary dispute doesn't change the score by itself.
5. AIskimo reviews the evidence and rescans. Target: **2 business days** for urgent badge suspensions and **5 business days** for other disputes.
6. Record the outcome and any score change in the public change history, without publishing the reporter's personal details. A rejected dispute keeps the existing score and records the reason privately for the reporter.
7. The maker can request one further review by a different reviewer within 14 days.
8. Disputes and outcomes don't depend on payment.

## 8. Badge rules

**Approved wording:** **Security checked by AIskimo · AI×CYBER**

### When a badge is granted

- The listing is published and has completed at least one passive scan.
- Its label is **Strong** or **Good**. CEO decided on 31 Dec 2026 that, for now, only these listings receive a badge; CEO confirms the final rule at PR review.
- The check is not stale.
- The badge is dynamic and always shows the current label and last-checked date alongside the approved wording.
- Offer HTML and Markdown snippets for the maker to copy. The maker doesn't need a badge to be listed.

### When a badge is suspended or revoked

| Situation | Action |
|---|---|
| Listing becomes stale | Suspend: show **AIskimo · check overdue** |
| Label drops to Caution or Insufficient evidence | Suspend: show **AIskimo · review current status** |
| Label becomes High concern | Revoke: show **AIskimo · security concerns found** |
| Serious finding is under urgent review, or the badge is being used misleadingly | Suspend or revoke, depending on severity |
| Listing is unpublished or the maker requests removal of the listing | Revoke: show a neutral **AIskimo** image |

Suspended and revoked images must not contain "Security checked by AIskimo". Update the same image URL and purge its cache within 5 minutes. Restore the approved badge automatically only after a new completed scan meets all granting conditions. Keep an internal audit record and show badge-status changes on the listing.

### How the badge links back

Every snippet links the image to the canonical AIskimo listing:

```html
<a href="https://aiskimo.com/tools/{slug}?utm_source=badge&utm_medium=referral">
  <img src="https://aiskimo.com/badge/{slug}.svg"
       alt="Security checked by AIskimo · AI×CYBER">
</a>
```

```markdown
[![Security checked by AIskimo · AI×CYBER](https://aiskimo.com/badge/{slug}.svg)](https://aiskimo.com/tools/{slug}?utm_source=badge&utm_medium=referral)
```

- The listing canonical URL ignores the tracking parameters.
- Backlinks are requested as part of the provided embed so readers can see the evidence. AIskimo doesn't require followed links, exchange badges for ranking, or penalise makers who use nofollow.
- Makers may not alter the badge to imply certification, combine it with payment claims, or display an old saved copy after revocation.
- AIskimo's outbound links to submitted products use `rel="ugc"` or `nofollow` until reviewed.
