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
# read its own definition but not edit it. Apply them from a machine with
# admin credentials.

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
  deploy_role_arn    = "arn:aws:iam::${local.account_id}:role/${local.deploy_role_name}"
  log_group_prefix   = "arn:aws:logs:${var.aws_region}:${local.account_id}:log-group"
  managed_ssm_params = "${local.ssm_arn_prefix}${var.ssm_prefix}/api-*"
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
      {
        Sid      = "ApiGateway"
        Effect   = "Allow"
        Action   = ["apigateway:GET", "apigateway:POST", "apigateway:PUT", "apigateway:PATCH", "apigateway:DELETE"]
        Resource = "arn:aws:apigateway:${var.aws_region}::/*"
      },
      {
        Sid    = "LambdaExecutionRole"
        Effect = "Allow"
        Action = [
          "iam:GetRole", "iam:CreateRole", "iam:DeleteRole", "iam:UpdateRole",
          "iam:UpdateAssumeRolePolicy", "iam:TagRole", "iam:UntagRole",
          "iam:ListRolePolicies", "iam:ListAttachedRolePolicies", "iam:ListInstanceProfilesForRole",
          "iam:GetRolePolicy", "iam:PutRolePolicy", "iam:DeleteRolePolicy",
          "iam:AttachRolePolicy", "iam:DetachRolePolicy",
        ]
        Resource = local.lambda_role_arn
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
