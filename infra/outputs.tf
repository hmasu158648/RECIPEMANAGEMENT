# 値は画面に出さない(公開しないため)。見るとき: terraform output -raw public_ip
output "public_ip" {
  description = "EC2 の公開 IP(停止して開始すると変わる)"
  value       = aws_instance.app.public_ip
  sensitive   = true
}

output "db_host" {
  description = "RDS の接続先(EC2 からだけつながる)"
  value       = aws_db_instance.main.address
  sensitive   = true
}
