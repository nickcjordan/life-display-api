# Secrets in SSM Parameter Store
#
# Everything secret for this project lives under var.ssm_prefix
# (default /life-display), as SecureStrings unless noted.
#
# Set by hand, never by Terraform, so the values stay out of Terraform state
# and out of the repo (see "Secrets" in README.md for the commands):
#
#   /life-display/openweather-api-key   OpenWeatherMap One Call 3.0 key
#   /life-display/anthropic-api-key     Claude API key, for choosing headlines
#   /life-display/wifi-ssid             WiFi network name for the ESP32
#   /life-display/wifi-password         WiFi password for the ESP32
#   /life-display/special-days          Birthdays and anniversaries (JSON)
#
# Written by Terraform below, because Terraform generates them:
#
#   /life-display/api-key               API Gateway key the ESP32 sends
#   /life-display/api-base-url          Base URL of the deployed API (String)
#
# Written by the Lambda itself, twice a day:
#
#   /life-display/news-edition          The headlines being shown (String)
#
# The firmware repo's scripts/gen-secrets.ps1 reads the WiFi and API ones to
# build src/config/secrets.h.

locals {
  ssm_openweather_api_key = "${var.ssm_prefix}/openweather-api-key"
  ssm_special_days        = "${var.ssm_prefix}/special-days"
  ssm_anthropic_api_key   = "${var.ssm_prefix}/anthropic-api-key"
  ssm_news_edition        = "${var.ssm_prefix}/news-edition"

  # Parameter names start with "/", so the ARN is "...:parameter" + name.
  ssm_arn_prefix = "arn:aws:ssm:${var.aws_region}:${data.aws_caller_identity.current.account_id}:parameter"
}

resource "aws_ssm_parameter" "api_key" {
  name        = "${var.ssm_prefix}/api-key"
  description = "API Gateway key the ESP32 sends in the x-api-key header"
  type        = "SecureString"
  value       = aws_api_gateway_api_key.esp32_key.value
}

resource "aws_ssm_parameter" "api_base_url" {
  name        = "${var.ssm_prefix}/api-base-url"
  description = "Base URL of the Life Display API, used to generate secrets.h"
  type        = "String"
  value       = aws_api_gateway_stage.prod.invoke_url
}
