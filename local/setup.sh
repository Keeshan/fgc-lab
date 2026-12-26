#!/bin/sh
# Waits for the emulator, applies infra/ to it and records where CloudFront is listening.
set -eu
rm -f /shared/port
home=/creds/.aws/emulator/9297
export AWS_CONFIG_FILE=$home/config AWS_SHARED_CREDENTIALS_FILE=$home/emulator_credentials AWS_CA_BUNDLE=$home/ca.pem
export AWS_ENDPOINT_URL=https://localhost:9297 AWS_ENDPOINT_URL_S3_CONTROL=http://localhost:9298 AWS_REGION=us-east-1
export NO_PROXY=localhost,127.0.0.1,.localhost no_proxy=localhost,127.0.0.1,.localhost

python - <<'PY'
import ssl, time, urllib.request
for _ in range(60):
    try:
        ca = '/creds/.aws/emulator/9297/ca.pem'
        urllib.request.urlopen('https://localhost:9297/__admin/health', context=ssl.create_default_context(cafile=ca), timeout=2)
        break
    except OSError:
        time.sleep(1)
else:
    raise SystemExit('the emulator did not start')
PY
python /opt/local/s3control.py &

# The emulator forgets everything when it stops, so start from nothing each time.
work=/tmp/app
rm -rf "$work" && mkdir -p "$work/infra"
mkdir "$work/app"
cp -R /app/app/index.html /app/app/css /app/app/js "$work/app/"
cp /app/infra/*.tf "$work/infra/"
cd "$work/infra"
terraform init -input=false -no-color >/dev/null
terraform apply -input=false -auto-approve -no-color -var local=true
terraform output -raw domain | sed 's/.*://' >/shared/port
echo "Ready: https://localhost:8443"
