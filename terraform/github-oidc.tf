# Role that GitHub Actions assumes to deploy this project.
#
# GitHub proves which repository and branch a workflow is running for with a
# short-lived OIDC token, so no AWS access keys are stored in GitHub. Only
# workflows running on the main branch of this repository can assume the role;
# pull requests, forks and other branches cannot.
#
# The account's GitHub OIDC provider already exists and is shared with other
# projects, so it is looked up here, not created.
#
# Changes to this file cannot be applied by the pipeline itself: the role may
# read its own definition but not edit it. The same is true of the Lambda's
# execution role and its policies in lambda.tf. Apply changes to either from a
# machine with admin credentials, before merging; a merge that reaches the
# pipeline first fails at the apply step.

variable "github_repository" {
  description = "GitHub repository (owner/name) allowed to deploy"
  type        = string
  default     = "nickcjordan/life-display-api"
}

variable "terraform_state_bucket" {
  description = "S3 bucket holding Terraform state (must match the backend block in main.tf)"
  type        = string
  default     = "life-display-terraform-state"
}

data "aws_iam_openid_connect_provider" "github" {
  url = "https://token.actions.githubusercontent.com"
}

locals {
  account_id         = data.aws_caller_identity.current.account_id
  deploy_role_name   = "life-display-github-deploy"
  lambda_role_arn    = "arn:aws:iam::${local.account_id}:role/${var.project_name}-lambda-execution-role"
  schedule_role_arn  = "arn:aws:iam::${local.account_id}:role/${var.project_name}-news-schedule-role"
  deploy_role_arn    = "arn:aws:iam::${local.account_id}:role/${local.deploy_role_name}"
  log_group_prefix   = "arn:aws:logs:${var.aws_region}:${local.account_id}:log-group"
  managed_ssm_params = "${local.ssm_arn_prefix}${var.ssm_prefix}/api-*"

  # API Gateway permissions are HTTP verbs on paths of its management API.
  # The REST API and the usage plan are named by id, so the paths below reach
  # this project's API and nothing else in the account.
  apigateway_arn_prefix = "arn:aws:apigateway:${var.aws_region}::"
  rest_api_arn          = "${local.apigateway_arn_prefix}/restapis/${aws_api_gateway_rest_api.main.id}"
  usage_plan_arn        = "${local.apigateway_arn_prefix}/usageplans/${aws_api_gateway_usage_plan.esp32_usage_plan.id}"
}

resource "aws_iam_role" "github_deploy" {
  name        = local.deploy_role_name
  description = "Assumed by GitHub Actions on ${var.github_repository} main to deploy Life Display"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Action    = "sts:AssumeRoleWithWebIdentity"
      Principal = { Federated = data.aws_iam_openid_connect_provider.github.arn }
      Condition = {
        StringEquals = {
          "token.actions.githubusercontent.com:aud" = "sts.amazonaws.com"
          "token.actions.githubusercontent.com:sub" = "repo:${var.github_repository}:ref:refs/heads/main"
        }
      }
    }]
  })
}

# Scoped to this project's resources. It deliberately cannot read the
# hand-set secrets (third-party API keys, WiFi credentials): only the two
# parameters Terraform itself writes.
resource "aws_iam_role_policy" "github_deploy" {
  name = "deploy"
  role = aws_iam_role.github_deploy.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid      = "StateBucketList"
        Effect   = "Allow"
        Action   = "s3:ListBucket"
        Resource = "arn:aws:s3:::${var.terraform_state_bucket}"
      },
      {
        Sid      = "StateObjects"
        Effect   = "Allow"
        Action   = ["s3:GetObject", "s3:PutObject", "s3:DeleteObject"]
        Resource = "arn:aws:s3:::${var.terraform_state_bucket}/life-display-api/*"
      },
      {
        Sid      = "Lambda"
        Effect   = "Allow"
        Action   = "lambda:*"
        Resource = "arn:aws:lambda:${var.aws_region}:${local.account_id}:function:${var.project_name}-*"
      },
      # Only this project's REST API and usage plan, by id. Because the ids
      # are fixed here, the pipeline cannot create either one from scratch or
      # replace it: the new one would have an id this policy does not cover.
      # That would be applied by hand, like any other change to this file.
      {
        Sid    = "ApiGateway"
        Effect = "Allow"
        Action = ["apigateway:GET", "apigateway:POST", "apigateway:PUT", "apigateway:PATCH", "apigateway:DELETE"]
        Resource = [
          local.rest_api_arn,
          "${local.rest_api_arn}/*",
          local.usage_plan_arn,
          "${local.usage_plan_arn}/*",
          # Any key id, because rotating the key (api_key_generation in
          # api-gateway.tf) replaces it and the new key has a new id.
          "${local.apigateway_arn_prefix}/apikeys/*",
          # Tags are set through /tags/<resource ARN>. API Gateway allows a
          # tag call only when the caller may also act on the resource being
          # tagged, so this does not reach other projects' resources.
          "${local.apigateway_arn_prefix}/tags/*",
        ]
      },
      # Creating the new key during a rotation. POST only: GET on this path
      # would list every API key in the region.
      {
        Sid      = "ApiGatewayCreateKey"
        Effect   = "Allow"
        Action   = "apigateway:POST"
        Resource = "${local.apigateway_arn_prefix}/apikeys"
      },
      # Read only. The pipeline reads the execution role to plan, and hands
      # it to the Lambda (next statement), but cannot change the role or its
      # policies, so it cannot widen what the Lambda is allowed to do. Changes
      # to the role in lambda.tf are applied by hand with admin credentials,
      # the same way this file is.
      {
        Sid    = "ReadLambdaExecutionRole"
        Effect = "Allow"
        Action = [
          "iam:GetRole", "iam:ListRolePolicies", "iam:ListAttachedRolePolicies",
          "iam:GetRolePolicy", "iam:ListInstanceProfilesForRole",
        ]
        Resource = [local.lambda_role_arn, local.schedule_role_arn]
      },
      # Read only, like the roles: news-schedule.tf is applied by hand.
      {
        Sid      = "ReadNewsSchedule"
        Effect   = "Allow"
        Action   = "scheduler:GetSchedule"
        Resource = "arn:aws:scheduler:${var.aws_region}:${local.account_id}:schedule/default/${var.project_name}-news-edition"
      },
      {
        Sid       = "PassExecutionRoleToLambda"
        Effect    = "Allow"
        Action    = "iam:PassRole"
        Resource  = local.lambda_role_arn
        Condition = { StringEquals = { "iam:PassedToService" = "lambda.amazonaws.com" } }
      },
      {
        Sid    = "ReadOwnRoleForPlan"
        Effect = "Allow"
        Action = [
          "iam:GetRole", "iam:ListRolePolicies", "iam:ListAttachedRolePolicies", "iam:GetRolePolicy",
        ]
        Resource = local.deploy_role_arn
      },
      {
        Sid      = "ReadOidcProvider"
        Effect   = "Allow"
        Action   = ["iam:ListOpenIDConnectProviders", "iam:GetOpenIDConnectProvider"]
        Resource = "*"
      },
      {
        Sid    = "LogGroups"
        Effect = "Allow"
        Action = [
          "logs:CreateLogGroup", "logs:DeleteLogGroup",
          "logs:PutRetentionPolicy", "logs:DeleteRetentionPolicy",
          "logs:TagResource", "logs:UntagResource", "logs:ListTagsForResource", "logs:ListTagsLogGroup",
        ]
        Resource = [
          "${local.log_group_prefix}:/aws/lambda/${var.project_name}-*",
          "${local.log_group_prefix}:/aws/apigateway/${var.project_name}*",
        ]
      },
      {
        Sid      = "DescribeLogGroups"
        Effect   = "Allow"
        Action   = "logs:DescribeLogGroups"
        Resource = "*"
      },
      {
        Sid    = "ManagedParameters"
        Effect = "Allow"
        Action = [
          "ssm:GetParameter", "ssm:GetParameters", "ssm:PutParameter", "ssm:DeleteParameter",
          "ssm:AddTagsToResource", "ssm:RemoveTagsFromResource", "ssm:ListTagsForResource",
        ]
        Resource = local.managed_ssm_params
      },
      {
        Sid      = "DescribeParameters"
        Effect   = "Allow"
        Action   = "ssm:DescribeParameters"
        Resource = "*"
      },
    ]
  })
}

output "github_deploy_role_arn" {
  description = "Role GitHub Actions assumes to deploy (stored as the AWS_DEPLOY_ROLE_ARN repository secret)"
  value       = aws_iam_role.github_deploy.arn
}
