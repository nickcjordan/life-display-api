# Where to pick up

Written 2026-12-29 when development moved to a new machine. This covers both
`life-display-api` (this repo) and `life-display` (the ESP32 firmware).
Background detail is in `DEV_CONTEXT.md` in each repo. Delete this file once
the list is done.

## 1. Bring three files over from the old machine

These are git-ignored and exist only on the old laptop. Copy them privately
(USB stick, password manager, encrypted share). Do not commit them.

| File | Needed for |
|---|---|
| `life-display-api/terraform/terraform.tfstate` | Terraform's record of what is deployed. Without it, `terraform apply` tries to create everything a second time |
| `life-display-api/terraform/terraform.tfvars` | The OpenWeatherMap and GNews keys and the location settings |
| `life-display/src/config/secrets.h` | WiFi credentials, API URL and API key for the firmware |

If the state file cannot be recovered, do not run `terraform apply` from a
fresh clone. Either `terraform import` the existing resources or destroy them
in the AWS console and redeploy from scratch.

## 2. Rotate the exposed keys

Both repos are public, and real keys were committed to this one in commits
`af907c6` and `c612e7b`. Editing the files does not remove them from git
history, so the keys themselves must be replaced.

- [ ] **OpenWeatherMap, current key.** Committed in
      `postman_collection_openweathermap.json`. On openweathermap.org, under
      API keys, generate a new key and delete the old one. Put the new key in
      `terraform.tfvars` as `openweather_api_key`.
- [ ] **OpenWeatherMap, older key.** Committed in
      `terraform/terraform.tfvars.example`. Delete it on the same page if it
      still exists.
- [ ] **API Gateway key.** Committed in `postman_collection.json`, together
      with the real API URL. With the state file in place, run from
      `terraform/`:

      ```powershell
      terraform apply -replace="aws_api_gateway_api_key.esp32_key"
      terraform output -raw api_key_value
      ```

      Terraform should also recreate the usage plan association
      (`aws_api_gateway_usage_plan_key.esp32_key_association`); check the plan
      shows that before approving. Without the state file, delete and recreate
      the key in the AWS console under API Gateway, API keys, and attach it to
      the usage plan.
- [ ] **Redeploy** with `.\scripts\deploy.ps1` so the Lambda picks up the new
      OpenWeatherMap key.
- [ ] **Update the firmware.** Put the new API key in
      `life-display/src/config/secrets.h` as `API_KEY` and reflash the device.
      It will stop getting data as soon as the old key is replaced.
- [ ] **GNews key.** It was not found in either repo, so it does not need
      rotating unless it was shared some other way.

## 3. Clean the committed files

- [ ] Replace the real values in `postman_collection.json`,
      `postman_collection_openweathermap.json` and
      `terraform/terraform.tfvars.example` with placeholders such as
      `your-api-key-here`. Use Postman variables for the key and base URL.
- [ ] Add `gnews_api_key = "your-gnews-key-here"` to
      `terraform.tfvars.example`. It is missing, and without that variable a
      deploy succeeds but `/news` does not work.
- [ ] Optional: rewrite history to remove the old values (for example with
      `git filter-repo`) and force-push. This is tidiness only once the keys
      are rotated.

## 4. Fix the fragile setup

- [ ] **Move Terraform state to S3.** Create a bucket, enable the
      `backend "s3"` block in `terraform/main.tf`, then run
      `terraform init -migrate-state`. This ends the dependency on one
      machine's disk.
- [ ] **Commit the lock files.** `package-lock.json` and
      `.terraform.lock.hcl` are git-ignored, so dependency versions differ
      between machines. Remove them from `.gitignore` and commit them.
- [ ] **Make the checks runnable.** In `lambda/`, `npm run build` passes, but
      `npm run lint` fails (no ESLint config) and `npm test` fails (no test
      files). There is no `typecheck` script.
- [ ] **Stop tracking `.claude/settings.local.json`** in this repo; it is
      machine-specific.

## 5. Firmware repo (`life-display`)

- [ ] Install PlatformIO and run `pio run`. The last commit from the old
      machine was never compile-checked because PlatformIO was broken there.
- [ ] Add `src/config/secrets.h.template` with placeholder values. The READMEs
      refer to it but it does not exist.
- [ ] Add `.claude/settings.local.json` to `.gitignore`.
- [ ] Rebuild the firmware Postman collection if wanted. The old one
      (`ESP32_Weather_API.postman_collection.json`) was left off GitHub because
      it held the live API key.

## 6. Then resume development

Work stopped on 2026-01-31 with the weather, time and news views built
against `/weather`, `/time` and `/news`. See the timeline in each
`DEV_CONTEXT.md` for what was built and in what order.
