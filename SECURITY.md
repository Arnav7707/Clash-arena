# Security Policy

## Supported versions

This project is maintained on the `security/admin-portal-access` branch.
Only the latest commit on that branch receives security fixes.

## Reporting a vulnerability

Please report security issues privately. Do not open a public issue.

- Email: use the GitHub "Report a vulnerability" button on the repository's Security tab.
- Alternatively, contact the repository owner through GitHub.

Please include:
- A description of the issue.
- Steps to reproduce.
- The affected file and commit, if known.
- The impact you expect.

We aim to acknowledge reports within 7 days.

## Secret management

- Never commit real credentials. Only `.env.example` files belong in the repository.
- Real values live in local `.env` files (gitignored) and in the deployment platform's secret store.
- Supabase keys: the frontend uses only the anon key. The service-role key is never shipped to the client and is used only in Edge Functions.
- If a secret is leaked, rotate it immediately in the Supabase dashboard and update the deployment secrets.

## Branch protection

- `main` and `security/admin-portal-access` are protected.
- Force pushes and branch deletions are blocked.
- Pull requests require at least one approving review, code owner review, and conversation resolution.
- Linear history is required.

## Database security

- Row Level Security is enabled on all tables.
- Admin operations are authorized server-side through Supabase RPCs and Edge Functions.
- The frontend never trusts admin flags; `is_super_admin` is derived from the database.

## Incident response

1. Rotate the affected credential.
2. Remove the secret from the source and rewrite history if needed.
3. Review audit logs for unauthorized access.
4. Notify affected users if data was exposed.

## Backup and recovery

- Keep a local backup of the repository before any history rewrite.
- Use `git filter-branch` or `git filter-repo` to scrub secrets from history, then force-push only after approval.
