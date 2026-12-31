# IAM Role for Lambda execution
#
# The pipeline can read this role, its attachment and its inline policy, but
# not change them (see github-oidc.tf). Apply a change to any of the three
# from a machine with admin credentials before merging it.
resource "aws_iam_role" "lambda_execution" {
  name = "${var.project_name}-lambda-execution-role"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Action = "sts:AssumeRole"
      Effect = "Allow"
      Principal = {
        Service = "lambda.amazonaws.com"
      }
    }]
  })
}

# CloudWatch Logs policy
resource "aws_iam_role_policy_attachment" "lambda_logs" {
  role       = aws_iam_role.lambda_execution.name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole"
}

# Let the Lambda read (and decrypt) only the parameters it uses: the weather
# API key, and the birthdays and anniversaries for the calendar.
# No kms:Decrypt statement is needed: the parameters use the AWS-managed
# aws/ssm key, whose key policy already allows decryption through SSM for
# principals in this account that are allowed to read the parameter.
resource "aws_iam_role_policy" "lambda_read_secrets" {
  name = "${var.project_name}-read-secrets"
  role = aws_iam_role.lambda_execution.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect = "Allow"
      Action = "ssm:GetParameter"
      Resource = [
        "${local.ssm_arn_prefix}${local.ssm_openweather_api_key}",
        "${local.ssm_arn_prefix}${local.ssm_special_days}",
      ]
    }]
  })
}

# Let the Lambda save and read the current news edition, and ask one AI model
# to choose it. The model is called through its global inference profile, which
# needs permission on the profile and on the model it routes to.
resource "aws_iam_role_policy" "lambda_news_edition" {
  name = "${var.project_name}-news-edition"
  role = aws_iam_role.lambda_execution.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect   = "Allow"
        Action   = ["ssm:GetParameter", "ssm:PutParameter"]
        Resource = "${local.ssm_arn_prefix}${local.ssm_news_edition}"
      },
      {
        Effect = "Allow"
        Action = "bedrock:InvokeModel"
        Resource = [
          "arn:aws:bedrock:${var.aws_region}:${data.aws_caller_identity.current.account_id}:inference-profile/global.${local.headline_model}",
          "arn:aws:bedrock:${var.aws_region}::foundation-model/${local.headline_model}",
          "arn:aws:bedrock:::foundation-model/${local.headline_model}",
        ]
      },
    ]
  })
}

locals {
  headline_model = "anthropic.claude-haiku-5-5"
}

# Archive Lambda deployment package
#
# The file mode is fixed so the zip, and so its hash, is the same wherever it
# is built. Without it a zip built on Windows records different permissions
# from one built by the pipeline on Linux, and a plan run by hand shows a
# Lambda code update when the code has not changed.
data "archive_file" "lambda_zip" {
  type             = "zip"
  source_dir       = "${path.module}/../lambda/dist"
  output_path      = "${path.module}/.terraform/lambda-deployment.zip"
  output_file_mode = "0644"
}

resource "aws_lambda_function" "config_handler" {
  filename         = data.archive_file.lambda_zip.output_path
  function_name    = "${var.project_name}-handler"
  role             = aws_iam_role.lambda_execution.arn
  handler          = "index.handler"
  source_code_hash = data.archive_file.lambda_zip.output_base64sha256
  runtime          = "nodejs22.x"
  memory_size      = var.lambda_memory_size
  timeout          = var.lambda_timeout

  environment {
    variables = {
      OPENWEATHER_API_KEY_PARAM           = local.ssm_openweather_api_key
      SPECIAL_DAYS_PARAM                  = local.ssm_special_days
      NEWS_EDITION_PARAM                  = local.ssm_news_edition
      HEADLINE_MODEL_ID                   = "global.${local.headline_model}"
      LATITUDE                            = var.latitude
      LONGITUDE                           = var.longitude
      LOCATION_NAME                       = var.location_name
      TIMEZONE                            = var.timezone
      AWS_NODEJS_CONNECTION_REUSE_ENABLED = "1" # Performance optimization
      LOG_LEVEL                           = var.environment == "prod" ? "info" : "debug"
    }
  }

  # Enable X-Ray tracing for debugging (optional)
  tracing_config {
    mode = var.environment == "prod" ? "Active" : "PassThrough"
  }
}

# CloudWatch Log Group with retention
resource "aws_cloudwatch_log_group" "lambda_logs" {
  name              = "/aws/lambda/${aws_lambda_function.config_handler.function_name}"
  retention_in_days = var.environment == "prod" ? 30 : 7
}
