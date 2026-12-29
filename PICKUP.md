# Where to pick up

Covers both `life-display-api` (this repo) and `life-display` (the ESP32 firmware). Background detail is in `DEV_CONTEXT.md` in each repo. Delete this file once the list is done.

## Done on 2026-12-29

- [x] Terraform state moved to S3 (`life-display-terraform-state`). Verified with a no-change plan against the deployed resources.
- [x] OpenWeatherMap key, GNews key and WiFi credentials stored in SSM Parameter Store under `/life-display/`.
- [x] Lambda and Terraform changed to read the two API keys from Parameter Store at runtime. Terraform no longer has secret variables, and `terraform.tfvars` is no longer needed.
- [x] Real keys and the live URL removed from `postman_collection.json`, `postman_collection_openweathermap.json` and `terraform/terraform.tfvars.example`.
- [x] Lock files (`lambda/package-lock.json`, `terraform/.terraform.lock.hcl`) committed; `.claude/settings.local.json` untracked.
- [x] Lambda runtime moved from Node 18 to Node 22 in Terraform.

## Still to do

### 1. Deploy the changes above

- [ ] Run `.\scripts\deploy.ps1`. The plan should show three resources added (an IAM policy and two SSM parameters) and the Lambda updated in place.
- [ ] Check `/weather`, `/time` and `/news` still answer.

### 2. Rotate the keys that were public

Both repos are public, and real keys were committed to this one in commits `af907c6` and `c612e7b`. Removing them from the files does not remove them from git history, so the keys themselves must be replaced.

- [ ] **OpenWeatherMap, current key.** On openweathermap.org, under API keys, generate a new key and delete the old one. Store the new key with the `aws ssm put-parameter` command in the README. No redeploy is needed.
- [ ] **OpenWeatherMap, older key.** Delete it on the same page if it still exists.
- [ ] **API Gateway key.** Run `terraform apply -replace="aws_api_gateway_api_key.esp32_key"` from `terraform/`. Check the plan also recreates the usage plan association and updates `/life-display/api-key`.
- [ ] **Firmware.** Regenerate `secrets.h` with `scripts/gen-secrets.ps1` in `life-display` and reflash. The device stops getting data as soon as the old API key is replaced.
- [ ] **GNews key.** It was never committed, so it does not need rotating.
- [ ] Optional: rewrite history to remove the old values (for example with `git filter-repo`) and force-push. This is tidiness only once the keys are rotated.

### 3. Remaining cleanup in this repo

- [ ] Make the checks runnable: add an ESLint config and at least a smoke test, so `npm run lint` and `npm test` pass.
- [ ] Remove or finish the device-config code. `handlers/get-config.ts`, `update-config.ts`, `list-devices.ts` and `services/dynamodb.service.ts` are not routed in `index.ts`, and there is no DynamoDB table in Terraform.
- [ ] Delete the local backup copies of the old secret files in `~/.secrets/life-display/` once the deploy and rotation are confirmed.
