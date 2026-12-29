# Life Display API

AWS serverless backend for the Life Display, an ESP32 e-ink dashboard. The firmware lives in the companion repo, `life-display`.

One TypeScript Lambda sits behind API Gateway and serves three endpoints. Everything is managed by Terraform.

## API endpoints

| Endpoint | Description |
|----------|-------------|
| `GET /weather` | Current conditions, 12-hour hourly forecast, 8-day daily forecast |
| `GET /time` | Current time, date, greeting (e.g., "Good afternoon") |
| `GET /news` | Top 10 news headlines |

All endpoints require the `x-api-key` header.

## Third-party services

| Service | Used for |
|---------|----------|
| [OpenWeatherMap One Call API 3.0](https://openweathermap.org/api/one-call-3) | Weather data |
| [GNews API](https://gnews.io) | News headlines |

## Secrets

No secret is stored in this repo, in a git-ignored file, or in a Terraform variable. They all live in AWS SSM Parameter Store under `/life-display/`, encrypted as SecureStrings.

| Parameter | Set by | Read by |
|-----------|--------|---------|
| `/life-display/openweather-api-key` | You, by hand | Lambda, at runtime |
| `/life-display/gnews-api-key` | You, by hand | Lambda, at runtime |
| `/life-display/wifi-ssid` | You, by hand | Firmware `scripts/gen-secrets.ps1` |
| `/life-display/wifi-password` | You, by hand | Firmware `scripts/gen-secrets.ps1` |
| `/life-display/api-key` | Terraform | Firmware `scripts/gen-secrets.ps1` |
| `/life-display/api-base-url` (plain String) | Terraform | Firmware `scripts/gen-secrets.ps1` |

To set or rotate one of the hand-set values, run this in PowerShell. It prompts for the value so the secret never appears in your command history:

```powershell
aws ssm put-parameter --name /life-display/openweather-api-key --type SecureString --overwrite --value (Read-Host "New value")
```

The Lambda caches each key for five minutes, so a rotated key is picked up without a redeploy.

To rotate the API Gateway key the ESP32 uses, replace it with Terraform, then regenerate `secrets.h` in the firmware repo and reflash:

```powershell
terraform apply -replace="aws_api_gateway_api_key.esp32_key"
```

## Terraform state

State is stored in the S3 bucket `life-display-terraform-state` (private, versioned, encrypted), with S3-native locking. Nothing about the deployment depends on files on one machine; a fresh clone only needs `terraform init`.

The bucket is the one resource Terraform does not manage. It was created once with:

```powershell
aws s3api create-bucket --bucket life-display-terraform-state --region us-east-1
aws s3api put-public-access-block --bucket life-display-terraform-state --public-access-block-configuration BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true
aws s3api put-bucket-versioning --bucket life-display-terraform-state --versioning-configuration Status=Enabled
```

Old state versions are kept for 90 days, so a bad apply can be recovered from the bucket's version history.

## Deploying

### Prerequisites

- Node.js 22+, Terraform 1.10+, AWS CLI v2 with credentials configured
- The four hand-set parameters above exist in Parameter Store

### Deploy infrastructure and Lambda

Run from the repo root in PowerShell:

```powershell
.\scripts\deploy.ps1
```

This builds the Lambda, shows the Terraform plan, and applies it after you confirm.

### Settings

Location, timezone and news region have defaults in `terraform/variables.tf` (Plano, TX). To override one, copy `terraform/terraform.tfvars.example` to `terraform/terraform.tfvars` and uncomment the line. That file holds no secrets.

### Get the API URL

```powershell
cd terraform
terraform output api_endpoint
```

## Development

From `lambda/`:

```powershell
npm ci
npm run build
```

`npm run lint` and `npm test` are not usable yet: there is no ESLint config and there are no tests.

## More

- `DEV_CONTEXT.md`: history and non-obvious background
- `PROJECT_SPECS.md`: the original API specification (partly superseded)
