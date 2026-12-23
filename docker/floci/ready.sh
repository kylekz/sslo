#!/bin/sh
# Runs inside the floci container once it is up. SES refuses mail from senders it has not verified
set -eu
aws sesv2 create-email-identity --region "$AWS_REGION" --email-identity "$EMAIL_FROM"
