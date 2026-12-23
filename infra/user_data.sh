#!/bin/bash
# EC2 が最初に起動するときに、1回だけ root で実行される準備の処理。
# 内容は tfstate にそのまま残るので、パスワードなどの秘密を書かない。
# 記録は、EC2 の /var/log/cloud-init-output.log に残る。

# 途中で失敗したら、そこで止める(nginx が起動しないので、画面が開かず、失敗に気づける)
set -euxo pipefail

# 1. swap(1GB)。メモリ 1GB の不足を、ディスクで補う
dd if=/dev/zero of=/swapfile bs=128M count=8
chmod 600 /swapfile
mkswap /swapfile
swapon /swapfile
echo '/swapfile swap swap defaults 0 0' >> /etc/fstab

# 2. Python 3.13(API を動かす)
dnf install -y python3.13 python3.13-pip

# 3. nginx(画面を配信する)。「画面が開く = 準備が終わった」と分かるように、最後に起動する
dnf install -y nginx
systemctl enable --now nginx
