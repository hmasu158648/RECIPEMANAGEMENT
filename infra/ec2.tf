# EC2 と、その通信のルール。

resource "aws_security_group" "ec2" {
  name        = "${local.name}-ec2"
  description = "EC2 for recipe management app" # 日本語は使えない
  vpc_id      = aws_vpc.main.id

  tags = { Name = "${local.name}-ec2" }
}

# 内向き: 自分の IP からの、画面(80)と SSH(22)だけ
resource "aws_vpc_security_group_ingress_rule" "ec2" {
  for_each = { http = 80, ssh = 22 }

  security_group_id = aws_security_group.ec2.id
  description       = "${each.key} from my IP"
  cidr_ipv4         = "${var.my_ip}/32"
  ip_protocol       = "tcp"
  from_port         = each.value
  to_port           = each.value
}

# 外向き: ソフトを取得するための 80 と 443 だけ(0.0.0.0/0 は、承認済みの例外)
resource "aws_vpc_security_group_egress_rule" "ec2" {
  for_each = { http = 80, https = 443 }

  security_group_id = aws_security_group.ec2.id
  description       = "${each.key} to download packages"
  cidr_ipv4         = "0.0.0.0/0"
  ip_protocol       = "tcp"
  from_port         = each.value
  to_port           = each.value
}

# 登録するのは公開鍵だけ。秘密鍵は PC から出さない
resource "aws_key_pair" "main" {
  key_name   = local.name
  public_key = file(pathexpand(var.public_key_path))
}

# 最新の Amazon Linux 2023(標準版。minimal と ECS 用は、名前が違うので当たらない)
data "aws_ami" "al2023" {
  owners      = ["amazon"]
  most_recent = true

  filter {
    name   = "name"
    values = ["al2023-ami-2023.*-x86_64"]
  }
}

resource "aws_instance" "app" {
  ami                    = data.aws_ami.al2023.id
  instance_type          = "t3.micro"
  subnet_id              = aws_subnet.public.id
  vpc_security_group_ids = [aws_security_group.ec2.id]
  key_name               = aws_key_pair.main.key_name

  # CPU を使いすぎても、追加料金にせず、遅くするだけにする
  credit_specification {
    cpu_credits = "standard"
  }

  root_block_device {
    volume_type = "gp3"
    volume_size = 8 # GB
    encrypted   = true
  }

  # EC2 の情報を読む窓口を、安全な方式(IMDSv2)だけにする
  metadata_options {
    http_tokens = "required"
  }

  # 最初の起動のときに、nginx などを自動で入れる。改行は、Linux で動く LF にそろえる
  user_data = replace(file("${path.module}/user_data.sh"), "\r\n", "\n")
  # 内容を書き換えたら、EC2 を作り直す(作り直さないと、新しい内容が実行されない)
  user_data_replace_on_change = true

  tags = { Name = local.name }

  # 起動してすぐソフトを取得するので、インターネットへの経路と許可を、先に作る
  depends_on = [
    aws_route_table_association.public,
    aws_vpc_security_group_egress_rule.ec2,
  ]

  lifecycle {
    # 新しい AMI が出ても、EC2 を作り直さない(中に入れたものが消えるのを防ぐ)
    ignore_changes = [ami]
  }
}
