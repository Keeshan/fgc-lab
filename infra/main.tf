terraform {
  required_version = ">= 1.9"
  required_providers {
    aws = { source = "hashicorp/aws", version = "~> 6.75" }
  }
}

provider "aws" {
  region            = "us-east-1"
  s3_use_path_style = var.local
}

resource "aws_s3_bucket" "site" {
  bucket = var.name
}

resource "aws_s3_object" "app" {
  for_each     = local.files
  bucket       = aws_s3_bucket.site.id
  key          = each.value
  source       = contains(keys(local.games), each.value) ? null : "${local.app}/${each.value}"
  content      = lookup(local.games, each.value, null)
  source_hash  = contains(keys(local.games), each.value) ? md5(local.games[each.value]) : filemd5("${local.app}/${each.value}")
  content_type = local.types[reverse(split(".", each.value))[0]]
}

# Names only what is published, so the app never asks for a file that isn't there.
resource "aws_s3_object" "listing" {
  bucket       = aws_s3_bucket.site.id
  key          = "js/packs/files.js"
  content      = local.listing
  source_hash  = md5(local.listing)
  content_type = local.types.js
}

resource "aws_cloudfront_origin_access_control" "site" {
  name                              = var.name
  origin_access_control_origin_type = "s3"
  signing_behavior                  = "always"
  signing_protocol                  = "sigv4"
}

resource "aws_cloudfront_distribution" "site" {
  enabled             = true
  default_root_object = "index.html"

  origin {
    domain_name              = aws_s3_bucket.site.bucket_regional_domain_name
    origin_id                = "site"
    origin_access_control_id = aws_cloudfront_origin_access_control.site.id
  }

  default_cache_behavior {
    target_origin_id       = "site"
    viewer_protocol_policy = "redirect-to-https"
    allowed_methods        = ["GET", "HEAD"]
    cached_methods         = ["GET", "HEAD"]
    cache_policy_id        = "658327ea-f89d-4fab-a63d-7e88639e58f6" # AWS managed CachingOptimized
  }

  restrictions {
    geo_restriction {
      restriction_type = "none"
    }
  }

  viewer_certificate {
    cloudfront_default_certificate = true
  }
}

resource "aws_s3_bucket_policy" "site" {
  bucket = aws_s3_bucket.site.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{ Effect = "Allow", Principal = { Service = "cloudfront.amazonaws.com" },
      Action = "s3:GetObject", Resource = "${aws_s3_bucket.site.arn}/*",
    Condition = { StringEquals = { "AWS:SourceArn" = aws_cloudfront_distribution.site.arn } } }]
  })
}

output "domain" {
  value = aws_cloudfront_distribution.site.domain_name
}
