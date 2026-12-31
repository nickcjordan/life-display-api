# Life Display API

AWS serverless backend for the Life Display, an ESP32 e-ink dashboard. The firmware lives in the companion repo, `life-display`.

One TypeScript Lambda sits behind API Gateway and serves three endpoints. Everything is managed by Terraform.

## API endpoints

| Endpoint | Description |
|----------|-------------|
| `GET /weather` | Current conditions, 24-hour hourly forecast, 8-day daily forecast, and any official weather alerts that have not ended |
| `GET /weather/scene` | A picture of the current weather for the top of the weather screen, as raw ink data. See [Weather scene](#weather-scene). Send `Accept: application/octet-stream`; without it the bytes come back as base64 text |
| `GET /time` | Current time, date, greeting (e.g., "Good afternoon"), birthdays and anniversaries |
| `GET /news` | Up to twelve headlines, the first of each topic with a short description, from the current news edition. See [News](#news) |
| `GET /home` | The home dashboard in one small response: date, current weather, the first weather alert if there is one, the next twelve hours in two-hour steps, tomorrow, the top three headlines, and any birthday or anniversary that falls today. Carries a `contentHash` that changes only when something shown changes |

All endpoints require the `x-api-key` header.

## Weather scene

`GET /weather/scene` draws an 800 x 150 picture for the display's three inks: the sky for the current weather and time of day behind a brick house and its trees. The picture looks south, so the sun rises on the left and sets on the right. Rain and snow follow their strength and the wind, the moon shows its phase, windows light up after dark, and the small trees by the door change with the seasons. In the yard, a flag and the grass show the wind, puddles come with rain and a snowman with snow. Around the house, the chimney smokes when it is cold. The trees are bare in winter and turn in autumn. The moon shows only when it is really up. The device prints its numbers on top.

- `lambda/src/services/scene.service.ts` picks the scene from the weather and describes the byte format.
- `lambda/src/scene/scene.ts` draws the sky, and `halftone.ts` turns shades into ink dots using tone measurements of the real panel.
- `lambda/src/scene/foreground.ts` lays the house over the sky. The foreground is a separate layer, one label per pixel, so another drawing can take its place without changing the sky. `tools/scene-art/home.py` makes the current one.

To see every condition and time of day after a change:

```bash
cd lambda && npm run build && node ../tools/scene-art/preview.js ../build/scenes
```

## Third-party services

| Service | Used for |
|---------|----------|
| [OpenWeatherMap One Call API 3.0](https://openweathermap.org/api/one-call-3) | Weather data |
| The RSS feeds of about 15 news outlets | News headlines. No key or quota; the list is in `lambda/src/config/news-sources.ts` |
| [Claude API](https://platform.claude.com/docs) (Claude Haiku 5.5) | Chooses the headlines, twice a day |

## News

The news comes from outlets you choose, not from an aggregator. `lambda/src/config/news-sources.ts` lists each outlet's name, topic and feed URL.

The display cannot be clicked, so a headline has to say something on its own. Twice a day, at 5:45 AM and 4:45 PM, a schedule (`terraform/news-schedule.tf`) runs the news edition job:

1. It reads every outlet and keeps stories from the last 30 hours, usually 200 to 300 of them.
2. The word rules in `lambda/src/utils/headline-rules.ts` drop obvious teasers, then Claude chooses twelve, three on each of four topics, and puts the most important first. It leaves out teasers, galleries and lists, and keeps one headline per event. It only chooses: headlines are shown as the outlet wrote them. The instructions are in `lambda/src/services/headline-picker.service.ts`.
3. The result is saved in `/life-display/news-edition`.

Every display refresh reads the saved edition and never calls the AI.

- If Claude cannot be asked, the word rules choose on their own.
- If there is no edition from the last 20 hours, the outlets marked `backup` are read directly and the word rules are used.
- To change what can be chosen, edit the list of outlets and push. An outlet that cannot be reached is left out.
- To make a new edition now: `aws lambda invoke --function-name <lambda_function_name output> --cli-binary-format raw-in-base64-out --payload '{"job":"news-edition"}' out.json`
- Text is converted to plain ASCII, because the display's fonts have nothing else: curly quotes and dashes become straight ones and accents are dropped.

## Secrets

No secret is stored in this repo, in a git-ignored file, or in a Terraform variable. They all live in AWS SSM Parameter Store under `/life-display/`, encrypted as SecureStrings.

| Parameter | Set by | Read by |
|-----------|--------|---------|
| `/life-display/openweather-api-key` | You, by hand | Lambda, at runtime |
| `/life-display/special-days` | You, by hand | Lambda, at runtime |
| `/life-display/anthropic-api-key` | You, by hand | Lambda, at runtime |
| `/life-display/news-edition` | Lambda, twice a day | Lambda, at runtime |
| `/life-display/wifi-ssid` | You, by hand | Firmware `scripts/gen-secrets.ps1` |
| `/life-display/wifi-password` | You, by hand | Firmware `scripts/gen-secrets.ps1` |
| `/life-display/api-key` | Terraform | Firmware `scripts/gen-secrets.ps1` |
| `/life-display/api-base-url` (plain String) | Terraform | Firmware `scripts/gen-secrets.ps1` |

To set or rotate one of the hand-set values, run one of these. Each prompts for the value, so the secret never appears in your command history. `New value` is only the prompt's label; do not replace it.

PowerShell:

```powershell
aws ssm put-parameter --name /life-display/openweather-api-key --type SecureString --overwrite --value (Read-Host "New value")
```

Git Bash:

```bash
read -rsp "New value: " v && MSYS_NO_PATHCONV=1 aws ssm put-parameter --name /life-display/openweather-api-key --type SecureString --overwrite --value "$v"; unset v
```

The Lambda caches each key for five minutes, so a rotated key is picked up without a redeploy. A newly generated OpenWeatherMap key is rejected with a 401 until OpenWeatherMap activates it, which can take from a few minutes to a couple of hours, so keep the old key until the new one works.

To rotate the API Gateway key the ESP32 uses, raise the number in `terraform_data.api_key_generation` in `terraform/api-gateway.tf` and merge. The pipeline replaces the key and stores the new value. Then regenerate `secrets.h` in the firmware repo and reflash; the device's requests are refused until that is done.

### Birthdays and anniversaries

The calendar screen's birthdays and anniversaries are private, so they are in `/life-display/special-days` and never in this repo. The value is a JSON list; `kind` is `birthday` or `anniversary`:

```json
[
  {"date": "03-05", "name": "Alex", "kind": "birthday"},
  {"date": "06-21", "name": "Anniversary", "kind": "anniversary"}
]
```

To change them, edit a copy kept outside the repo and store it (Git Bash; the path must be a Windows one, such as `C:/Users/you/special-days.json`):

```bash
MSYS_NO_PATHCONV=1 aws ssm put-parameter --name /life-display/special-days --type SecureString --overwrite --value file://C:/Users/you/special-days.json
```

The Lambda picks up the change within five minutes, and the calendar at its next refresh.

## Terraform state

State is stored in the S3 bucket `life-display-terraform-state` (private, versioned, encrypted), with S3-native locking. Nothing about the deployment depends on files on one machine; a fresh clone only needs `terraform init`.

The bucket is the one resource Terraform does not manage. It was created once with:

```powershell
aws s3api create-bucket --bucket life-display-terraform-state --region us-east-1
aws s3api put-public-access-block --bucket life-display-terraform-state --public-access-block-configuration BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true
aws s3api put-bucket-versioning --bucket life-display-terraform-state --versioning-configuration Status=Enabled
```

Old state versions are kept for 90 days, so a bad apply can be recovered from the bucket's version history.

## Pipeline

GitHub Actions (`.github/workflows/ci.yml`) does the checking and the deploying:

- **Every pull request** runs typecheck, lint, tests, build, `terraform fmt -check` and `terraform validate`. Pull requests get no AWS access.
- **Every push to `main`** runs the same checks, then `terraform plan` and `terraform apply`, then calls every endpoint on the live API and fails if any does not return 200 or the scene is the wrong size.

`main` requires the `Checks` job to pass, and the repo allows auto-merge, so a pull request with auto-merge turned on merges and deploys by itself once it is green.

The Lambda is built once, in the checks job, which has no AWS access. The deploy job downloads that build, so it deploys exactly what was tested and runs no npm package of its own. The actions the workflow uses are pinned to full commit SHAs.

The deploy job gets short-lived AWS credentials through GitHub's OIDC login. It assumes the `life-display-github-deploy` role (`terraform/github-oidc.tf`), which only workflows on this repo's `main` branch can assume, and which is limited to this project's resources: its Lambda, its REST API and usage plan, its log groups, the two parameters Terraform writes, and the Terraform state. It cannot read the hand-set secrets, and it cannot change any IAM role. The only GitHub secret is `AWS_DEPLOY_ROLE_ARN`, the role's ARN.

### Changes the pipeline cannot apply

Two kinds of change must be applied from a machine with admin credentials, because the deploy role can read these resources but not edit them:

- Anything in `terraform/github-oidc.tf`: the deploy role and its policy.
- The Lambda's execution role, its policy attachment and its inline policies in `terraform/lambda.tf`.
- The news edition schedule and its role in `terraform/news-schedule.tf`.

Apply the change by hand first (see "Deploying by hand"), then merge. The pipeline then finds nothing left to do for those resources. If the merge goes first, the deploy job fails at `terraform apply` with an access-denied error, possibly after applying other changes from the same merge; apply by hand and re-run the job.

The deploy role's policy names the REST API and the usage plan by id. Replacing either one, or creating them from scratch in a new account, is therefore also a by-hand apply.

## Deploying by hand

Normally the pipeline deploys. To deploy from your own machine instead:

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
npm run typecheck
npm run lint
npm test
```

Tests are in `lambda/tests/`. They mock `fetch` and Parameter Store, so they need no network or AWS access.

## More

- `DEV_CONTEXT.md`: history and non-obvious background
- `PICKUP.md`: what is done and what is left
