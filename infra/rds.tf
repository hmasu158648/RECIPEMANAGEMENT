# RDS(MySQL)と、それを置く非公開サブネット、通信のルール。
# インターネットへの経路がなく、EC2 からだけ接続できる。

# RDS を置くには、別々の区画(AZ)のサブネットが2つ必要。
# 経路の表を付けないので、VPC の中だけで通信する
resource "aws_subnet" "private" {
  for_each = {
    "ap-northeast-1a" = "10.0.10.0/24"
    "ap-northeast-1c" = "10.0.11.0/24"
  }

  vpc_id            = aws_vpc.main.id
  cidr_block        = each.value
  availability_zone = each.key

  tags = { Name = "${local.name}-private-${each.key}" }
}

resource "aws_db_subnet_group" "main" {
  name       = local.name
  subnet_ids = [for subnet in aws_subnet.private : subnet.id]
}

# 外向きのルールは付けない
resource "aws_security_group" "rds" {
  name        = "${local.name}-rds"
  description = "RDS for recipe management app" # 日本語は使えない
  vpc_id      = aws_vpc.main.id

  tags = { Name = "${local.name}-rds" }
}

# RDS の内向き: EC2 からの 3306 だけ
resource "aws_vpc_security_group_ingress_rule" "rds_from_ec2" {
  security_group_id            = aws_security_group.rds.id
  description                  = "mysql from EC2"
  referenced_security_group_id = aws_security_group.ec2.id
  ip_protocol                  = "tcp"
  from_port                    = 3306
  to_port                      = 3306
}

# EC2 の外向き: RDS への 3306
resource "aws_vpc_security_group_egress_rule" "ec2_to_rds" {
  security_group_id            = aws_security_group.ec2.id
  description                  = "mysql to RDS"
  referenced_security_group_id = aws_security_group.rds.id
  ip_protocol                  = "tcp"
  from_port                    = 3306
  to_port                      = 3306
}

resource "aws_db_instance" "main" {
  identifier = local.name

  engine                     = "mysql"
  engine_version             = "8.4" # 細かい版は AWS に任せる(次の行が true のときだけ、この書き方ができる)
  auto_minor_version_upgrade = true

  # 無料枠に合わせた、最小の大きさ。max_allocated_storage を書かないので、ディスクは自動で増えない
  instance_class    = "db.t4g.micro"
  allocated_storage = 20 # GB
  storage_type      = "gp3"
  storage_encrypted = true
  multi_az          = false
  availability_zone = aws_subnet.public.availability_zone # EC2 と同じ区画に置く

  db_name  = "recipe"
  username = "admin"
  # 書き込み専用なので、tfstate にも plan にも残らない。値は scripts/aws.mjs が毎回作る
  password_wo         = var.db_password
  password_wo_version = 1

  db_subnet_group_name   = aws_db_subnet_group.main.name
  vpc_security_group_ids = [aws_security_group.rds.id]
  publicly_accessible    = false

  # 控えは PC に置くので、AWS 上の控え(スナップショット)は作らない
  backup_retention_period = 0
  skip_final_snapshot     = true
}
