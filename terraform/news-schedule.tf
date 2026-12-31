# Runs the news edition job: twice a day the Lambda reads every outlet, has
# the AI choose the headlines and saves them for the display's refreshes. It
# is the only thing that calls the AI.
#
# Created by hand, like the roles in lambda.tf: the pipeline can read this
# file's resources to plan, but not change them (see github-oidc.tf).

variable "news_edition_schedule" {
  description = "When a news edition is made, in the display's time zone. The first is ready before the display wakes at 6 AM"
  type        = string
  default     = "cron(45 5,16 * * ? *)"
}

resource "aws_iam_role" "news_schedule" {
  name = "${var.project_name}-news-schedule-role"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Action    = "sts:AssumeRole"
      Effect    = "Allow"
      Principal = { Service = "scheduler.amazonaws.com" }
      Condition = { StringEquals = { "aws:SourceAccount" = data.aws_caller_identity.current.account_id } }
    }]
  })
}

resource "aws_iam_role_policy" "news_schedule_invoke" {
  name = "invoke-lambda"
  role = aws_iam_role.news_schedule.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect   = "Allow"
      Action   = "lambda:InvokeFunction"
      Resource = aws_lambda_function.config_handler.arn
    }]
  })
}

resource "aws_scheduler_schedule" "news_edition" {
  name                         = "${var.project_name}-news-edition"
  description                  = "Chooses the headlines the display shows until the next run"
  schedule_expression          = var.news_edition_schedule
  schedule_expression_timezone = var.timezone

  flexible_time_window {
    mode = "OFF"
  }

  target {
    arn      = aws_lambda_function.config_handler.arn
    role_arn = aws_iam_role.news_schedule.arn
    input    = jsonencode({ job = "news-edition" })
  }
}
