# 構成の決まりが守られているかのテスト。AWS にはつながず、何も作らない(料金もかからない)。
# 実行: infra フォルダで terraform test

mock_provider "aws" {}

variables {
  my_ip           = "203.0.113.10" # 説明用の架空の IP
  public_key_path = "tests/dummy.pub"
  db_password     = "dummy-value-for-test" # 説明用の架空の値
}

run "network_rules" {
  command = plan

  assert {
    condition = nonsensitive(alltrue([
      for rule in aws_vpc_security_group_ingress_rule.ec2 : rule.cidr_ipv4 == "203.0.113.10/32"
    ]))
    error_message = "内向きは、自分の IP だけにしてください。"
  }

  assert {
    condition = toset([
      for rule in aws_vpc_security_group_ingress_rule.ec2 : "${rule.from_port}-${rule.to_port}"
    ]) == toset(["80-80", "22-22"])
    error_message = "内向きは、80 と 22 だけにしてください。"
  }

  assert {
    condition = toset([
      for rule in aws_vpc_security_group_egress_rule.ec2 : "${rule.from_port}-${rule.to_port}"
    ]) == toset(["80-80", "443-443"])
    error_message = "外向きは、80 と 443 だけにしてください。"
  }
}

run "free_tier_and_safety" {
  command = plan

  assert {
    condition     = aws_instance.app.instance_type == "t3.micro"
    error_message = "EC2 は、無料枠の対象の t3.micro にしてください。"
  }

  assert {
    condition     = aws_instance.app.credit_specification[0].cpu_credits == "standard"
    error_message = "CPU クレジットは、追加料金の出ない standard にしてください。"
  }

  assert {
    condition     = aws_instance.app.root_block_device[0].encrypted
    error_message = "ディスクを暗号化してください。"
  }

  assert {
    condition     = aws_instance.app.metadata_options[0].http_tokens == "required"
    error_message = "IMDSv2 を必須にしてください。"
  }
}

run "auto_setup" {
  command = plan

  assert {
    condition     = strcontains(aws_instance.app.user_data, "systemctl enable --now nginx")
    error_message = "最初の起動で、nginx を入れて起動してください。"
  }

  assert {
    condition     = startswith(aws_instance.app.user_data, "#!/bin/bash\n") && !strcontains(aws_instance.app.user_data, "\r")
    error_message = "user_data は #!/bin/bash で始め、改行を LF にしてください(CRLF では EC2 で動かない)。"
  }

  assert {
    condition     = aws_instance.app.user_data_replace_on_change
    error_message = "user_data を変えたら、EC2 を作り直す設定にしてください。"
  }
}

run "rds_is_private" {
  command = plan

  assert {
    condition     = !aws_db_instance.main.publicly_accessible
    error_message = "RDS を、インターネットに公開しないでください。"
  }

  assert {
    condition = alltrue([
      for rule in [aws_vpc_security_group_ingress_rule.rds_from_ec2, aws_vpc_security_group_egress_rule.ec2_to_rds] :
      rule.cidr_ipv4 == null && rule.from_port == 3306 && rule.to_port == 3306
    ])
    error_message = "RDS との通信は、セキュリティグループを相手にした 3306 だけにしてください。"
  }

  assert {
    condition     = aws_db_instance.main.storage_encrypted
    error_message = "RDS のディスクを暗号化してください。"
  }
}

run "rds_free_tier" {
  command = plan

  assert {
    condition = (
      aws_db_instance.main.instance_class == "db.t4g.micro" &&
      aws_db_instance.main.allocated_storage == 20 &&
      aws_db_instance.main.max_allocated_storage == null &&
      !aws_db_instance.main.multi_az
    )
    error_message = "RDS は、無料枠に合わせた大きさ(db.t4g.micro、20GB、1台、自動拡張なし)にしてください。"
  }

  assert {
    condition     = aws_db_instance.main.skip_final_snapshot && aws_db_instance.main.backup_retention_period == 0
    error_message = "有料になりうる、AWS 上の控えを作らないでください。"
  }
}

run "rejects_weak_password" {
  command = plan

  variables {
    db_password = "short"
  }

  expect_failures = [var.db_password]
}

run "rejects_everyone" {
  command = plan

  variables {
    my_ip = "0.0.0.0"
  }

  expect_failures = [var.my_ip]
}

run "rejects_range" {
  command = plan

  variables {
    my_ip = "203.0.113.0/24"
  }

  expect_failures = [var.my_ip]
}

run "rejects_private_key" {
  command = plan

  variables {
    public_key_path = "tests/dummy"
  }

  expect_failures = [var.public_key_path]
}
