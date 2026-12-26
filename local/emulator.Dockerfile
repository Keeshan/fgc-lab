# AWS Emulator, built as its documentation describes: no image is published.
FROM public.ecr.aws/amazonlinux/amazonlinux:2023-minimal
ARG TARGETARCH
RUN case "$TARGETARCH" in arm64) a=aarch64 ;; amd64) a=x86_64 ;; *) exit 1 ;; esac \
    && curl -fsSLo /tmp/e.rpm "https://downloads.aws.com/aws-emulator/packages/aws-emulator/LTS/latest/aws-emulator-$a.rpm" \
    && rpm -i /tmp/e.rpm && rm /tmp/e.rpm \
    && mkdir -p /creds && chown 1000 /creds
USER 1000
ENV HOME=/creds PATH=/opt/aws-emulator/bin:/usr/bin:/bin EMULATOR_TELEMETRY=off
ENTRYPOINT ["aws-emulator"]
