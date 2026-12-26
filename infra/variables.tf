variable "local" {
  description = "True against AWS Emulator, false against real AWS."
  type        = bool
  default     = false
}

variable "name" {
  description = "Name for the bucket and other resources. Bucket names are unique across AWS."
  type        = string
  default     = "fgc-lab"
}
