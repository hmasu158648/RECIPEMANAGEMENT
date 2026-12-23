# Terraform と AWS プロバイダーの版。実際に使う版は .terraform.lock.hcl で固定する。
terraform {
  required_version = "~> 1.17"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 6.75"
    }
  }
}

provider "aws" {
  region = "ap-northeast-1" # 東京

  # このアプリの資源だと分かるように、すべてに印(タグ)を付ける
  default_tags {
    tags = {
      Project = local.name
    }
  }
}
