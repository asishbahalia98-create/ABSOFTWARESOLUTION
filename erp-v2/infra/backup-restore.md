# ERP database backup and restore

The scheduled GitHub Actions backup runs daily at 02:15 UTC (07:45 India time) and can also be started manually from Actions.

## Required repository secrets

In GitHub, open Settings → Secrets and variables → Actions and add:

- `ERP_DATABASE_URL`: the Neon production database-owner connection string. Use the owner role so pg_dump can read all company data and RLS-protected tables.
- `ERP_BACKUP_ENCRYPTION_KEY`: a long, random passphrase used for AES-256 encryption. Store it in a password manager. Do not commit it or paste it into chat.

The repository is public, so backup artifacts are encrypted before upload. Only the encrypted `.dump.gpg` file and its SHA-256 checksum are stored as a 30-day Actions artifact. The unencrypted dump is deleted from the runner before upload.

## Current production backup status

The workflow schedule is present, but the 23 December 2026 scheduled run failed before creating a dump because both GitHub Actions secrets were empty. Until `ERP_DATABASE_URL` and `ERP_BACKUP_ENCRYPTION_KEY` are added and a successful artifact is visible, do not treat the scheduled backup as operational. Neon point-in-time history on the current Free plan is 6 hours; it is not a substitute for an encrypted off-site dump.

## Restore procedure

Download the encrypted artifact from the relevant workflow run. Verify and decrypt it locally:

```sh
sha256sum -c ab-erp-YYYYMMDDTHHMMSSZ.dump.gpg.sha256
gpg --batch --decrypt --pinentry-mode loopback \
  --passphrase "$ERP_BACKUP_ENCRYPTION_KEY" \
  --output ab-erp-restore.dump \
  ab-erp-YYYYMMDDTHHMMSSZ.dump.gpg
```

Create an empty restore database and set `RESTORE_DATABASE_URL` to its connection string. Then run:

```sh
RESTORE_DATABASE_URL="postgresql://..." sh erp-v2/infra/restore-postgres.sh ab-erp-restore.dump
```

The restore script refuses to restore over a non-empty target. Always restore to a separate database/branch first and validate the result before switching production.

## Additional restore point

A no-compute Neon branch snapshot named `pre-erp-pending-controls-20261222` was created from the production branch before the latest schema changes.
