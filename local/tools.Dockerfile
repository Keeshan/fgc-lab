# Terraform and its providers, plus the two small local helpers.
FROM public.ecr.aws/docker/library/python:3.12-slim
ARG TARGETARCH
ARG TF_VERSION=1.17.3
RUN python -c "import urllib.request as u,zipfile,io,os; z=zipfile.ZipFile(io.BytesIO(u.urlopen('https://releases.hashicorp.com/terraform/$TF_VERSION/terraform_${TF_VERSION}_linux_$TARGETARCH.zip').read())); z.extract('terraform','/usr/local/bin'); os.chmod('/usr/local/bin/terraform',0o755)"
COPY infra/main.tf infra/variables.tf /providers/
RUN cd /providers && CHECKPOINT_DISABLE=1 terraform providers mirror /mirror \
    && printf 'provider_installation {\n  filesystem_mirror {\n    path = "/mirror"\n  }\n}\n' > /etc/terraformrc
ENV TF_CLI_CONFIG_FILE=/etc/terraformrc CHECKPOINT_DISABLE=1
COPY local/setup.sh local/s3control.py local/gateway.py /opt/local/
