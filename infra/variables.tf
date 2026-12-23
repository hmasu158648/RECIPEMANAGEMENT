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
