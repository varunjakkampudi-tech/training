terraform {
  required_version = ">= 1.6, < 2.0"
}

variable "environment" {
  description = "Synthetic environment name for this offline lab."
  type        = string
  default     = "staging"

  validation {
    condition     = contains(["development", "staging"], var.environment)
    error_message = "Use development or staging for this offline lab."
  }
}

resource "terraform_data" "release_target" {
  input = {
    service     = "incident-ticket-api"
    environment = var.environment
  }
}

output "release_target" {
  value = terraform_data.release_target.output
}
