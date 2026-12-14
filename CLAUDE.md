Read AGENTS.md first and follow its project startup and decision rules.

## Project Summary

Static personal portfolio on Cloudflare Pages. No build step. No
frameworks. Plain HTML/CSS/JS. Style guide: JCS v1.4 (Playfair
Display, EB Garamond, DM Sans, DM Mono, #FFBCD9 pink accent).

Cloudflare Pages Functions handle APIs. D1 for metadata. R2 for
media storage. Cloudflare Access protects admin routes.

## Key Constraints

- Never introduce a build step or framework dependency
- Never break existing navigation or page rendering
- Keep README.md and AGENTS.md accurate after changes
- Admin routes are protected by Cloudflare Access, not tokens
- HEIC uploads convert to JPEG client-side before upload
- R2 presigned URLs target r2.cloudflarestorage.com, never r2.dev
- All decisions above Tier 1 follow BOUNDARIES.md protocol
- Irreversible changes to public pages require Jake's approval
