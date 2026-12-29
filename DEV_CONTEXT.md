# Development context

Notes captured on 2026-12-29 when development moved to a different machine.
They record what lived only on the original laptop and what is not obvious
from the code. Companion firmware repo: `life-display`.

## Terraform state is local

`terraform/main.tf` uses local state (the S3 backend block is commented out).
`terraform.tfstate` is git-ignored, so the record of the deployed AWS
resources exists only on the machine that last ran `terraform apply`
(last deploy: 2026-01-31).

Running `terraform apply` from a fresh clone without that file will try to
create a second copy of everything and will fail on name collisions.
Before deploying from a new machine, do one of these:

1. Copy `terraform/terraform.tfstate` across privately. Never commit it; it
   contains the API key and third-party keys in plain text.
2. Better: create an S3 bucket, enable the `backend "s3"` block in `main.tf`,
   and run `terraform init -migrate-state` on the original machine.

## Files that are not in the repo

| File | Why it is missing | What to do on a new machine |
|---|---|---|
| `terraform/terraform.tfstate` | Git-ignored, contains secrets | See above |
| `terraform/terraform.tfvars` | Git-ignored, contains secrets | Copy `terraform.tfvars.example` and fill in |
| `terraform/.terraform.lock.hcl` | Git-ignored | Recreated by `terraform init`; provider versions may drift within `~> 5.0` |
| `lambda/package-lock.json` | Git-ignored | Recreated by `npm install`; dependency versions are not pinned between machines |
| `terraform/lambda.zip`, `lambda/dist/` | Build output | Recreated by `scripts/deploy.ps1` |

### terraform.tfvars

`terraform.tfvars.example` is out of date. It predates the news endpoint and
has no `gnews_api_key`. That variable defaults to an empty string, so a deploy
without it succeeds but `/news` will not work. The real file sets:

- `aws_region`, `environment`, `project_name`
- `lambda_memory_size`, `lambda_timeout`
- `enable_cors`, `cors_allow_origins`
- `openweather_api_key` (required, One Call API 3.0 subscription)
- `latitude`, `longitude`, `location_name`, `timezone`
- `gnews_api_key`

`news_country` and `news_lang` are left at their defaults (`us`, `en`).

## Deploying

`.\scripts\deploy.ps1` from the repo root in PowerShell is the path that was
actually used. The `.sh` scripts were written first and have had less use.

After a deploy, the firmware needs two values in its `secrets.h`:
`terraform output` for the base URL and `terraform output -raw api_key_value`
for the API key.

## Checks

Run from `lambda/`. State as of 2026-12-29:

- `npm run build` (`tsc`) passes. There is no separate typecheck script.
- `npm run lint` fails: ESLint is installed but there is no config file.
- `npm test` fails: Jest is installed but there are no test files.

## Housekeeping

- Postman collections and `terraform.tfvars.example` are meant to hold
  placeholder values only. Check them before committing.
- `.claude/settings.local.json` is tracked here but is machine-specific.
- `REFACTOR_SUMMARY.md`, `QUICK_START.md` and `DEPLOYMENT.md` date from the
  first pass (2026-01-08) and predate `/time` polish and `/news`. `README.md`
  is the current reference.

## Timeline

Reconstructed from file dates and the session index on the original machine.
The full transcripts of these sessions no longer exist.

| Date | Work |
|---|---|
| 2026-01-08 to 01-09 | First pass: device config endpoints backed by DynamoDB, `/weather`, `/time`, Terraform, API key auth |
| 2026-01-09 to 01-19 | Postman collections, PowerShell deploy script |
| 2026-01-30 | `/news` endpoint via GNews. Original ask was "top 5 or so" stories with source, headline and blurb; it returns 10 |
| 2026-01-31 | Last deploy and README rewrite |

Development paused after 2026-01-31.
