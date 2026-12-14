#!/bin/sh
# S3 для вложений обращений (change add-support-tickets): SeaweedFS с одним ключом доступа из переменных S3_ACCESS_KEY / S3_SECRET_KEY.
set -eu
cat > /tmp/s3.json <<EOF
{"identities":[{"name":"ayon","credentials":[{"accessKey":"${S3_ACCESS_KEY}","secretKey":"${S3_SECRET_KEY}"}],"actions":["Admin","Read","Write","List","Tagging"]}]}
EOF
exec weed server -dir=/data -s3 -s3.port=8333 -s3.config=/tmp/s3.json
