# 人によって違う値。terraform.tfvars に書く(Git に入れない)。

variable "my_ip" {
  description = "接続を許可する自分のグローバル IP(IPv4。/32 は付けない)"
  type        = string
  sensitive   = true # plan などの画面に出さない

  validation {
    condition     = can(cidrhost("${var.my_ip}/32", 0)) && !startswith(var.my_ip, "0.")
    error_message = "my_ip は、203.0.113.10 のような IPv4 アドレスを1つだけ書いてください(/32 は付けない)。"
  }
}

variable "public_key_path" {
  description = "EC2 に登録する SSH の公開鍵(.pub)の場所"
  type        = string
  default     = "~/.ssh/recipeapp.pub"

  validation {
    condition     = endswith(var.public_key_path, ".pub")
    error_message = "公開鍵(.pub で終わるファイル)を指定してください。秘密鍵は指定しないでください。"
  }
}

# terraform.tfvars には書かない。scripts/aws.mjs が、環境変数で渡す
variable "db_password" {
  description = "RDS の管理者のパスワード"
  type        = string
  sensitive   = true
  ephemeral   = true # tfstate にも plan にも保存しない

  validation {
    condition     = can(regex("^[A-Za-z0-9_-]{16,41}$", var.db_password))
    error_message = "db_password は、英数字と _ - で、16文字以上41文字以下にしてください。"
  }
}
