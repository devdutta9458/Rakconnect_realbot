terraform {
  required_providers {
    aws = { source = "hashicorp/aws", version = "~> 5.0" }
  }
  backend "s3" {
    bucket = "rakconnect-terraform-state"
    key    = "prod/terraform.tfstate"
    region = "me-south-1"
  }
}

provider "aws" {
  region = var.aws_region
}

# ─── Variables ────────────────────────────────
variable "aws_region"     { default = "me-south-1" }
variable "project"        { default = "rakconnect" }
variable "environment"    { default = "prod" }
variable "db_password"    { sensitive = true }
variable "llm_instance"   { default = "g5.12xlarge" }  # GPU for LLM

locals {
  name_prefix = "${var.project}-${var.environment}"
  common_tags = {
    Project     = var.project
    Environment = var.environment
    ManagedBy   = "terraform"
  }
}

# ─── VPC ──────────────────────────────────────
module "vpc" {
  source  = "terraform-aws-modules/vpc/aws"
  version = "5.8.1"

  name = "${local.name_prefix}-vpc"
  cidr = "10.0.0.0/16"

  azs             = ["${var.aws_region}a", "${var.aws_region}b"]
  public_subnets  = ["10.0.1.0/24", "10.0.2.0/24"]
  private_subnets = ["10.0.10.0/24", "10.0.20.0/24"]

  enable_nat_gateway   = true
  single_nat_gateway   = true
  enable_dns_hostnames = true

  tags = local.common_tags
}

# ─── Security Groups ─────────────────────────
resource "aws_security_group" "alb" {
  name_prefix = "${local.name_prefix}-alb-"
  vpc_id      = module.vpc.vpc_id
  ingress { from_port = 80;  to_port = 80;  protocol = "tcp"; cidr_blocks = ["0.0.0.0/0"] }
  ingress { from_port = 443; to_port = 443; protocol = "tcp"; cidr_blocks = ["0.0.0.0/0"] }
  egress  { from_port = 0;   to_port = 0;   protocol = "-1";  cidr_blocks = ["0.0.0.0/0"] }
  tags = local.common_tags
}

resource "aws_security_group" "api" {
  name_prefix = "${local.name_prefix}-api-"
  vpc_id      = module.vpc.vpc_id
  ingress { from_port = 8080; to_port = 8080; protocol = "tcp"; security_groups = [aws_security_group.alb.id] }
  egress  { from_port = 0;    to_port = 0;    protocol = "-1";  cidr_blocks = ["0.0.0.0/0"] }
  tags = local.common_tags
}

resource "aws_security_group" "llm" {
  name_prefix = "${local.name_prefix}-llm-"
  vpc_id      = module.vpc.vpc_id
  ingress { from_port = 8000; to_port = 8001; protocol = "tcp"; security_groups = [aws_security_group.api.id] }
  ingress { from_port = 22;   to_port = 22;   protocol = "tcp"; cidr_blocks = ["10.0.0.0/16"] }
  egress  { from_port = 0;    to_port = 0;    protocol = "-1";  cidr_blocks = ["0.0.0.0/0"] }
  tags = local.common_tags
}

resource "aws_security_group" "db" {
  name_prefix = "${local.name_prefix}-db-"
  vpc_id      = module.vpc.vpc_id
  ingress { from_port = 5432; to_port = 5432; protocol = "tcp"; security_groups = [aws_security_group.api.id] }
  egress  { from_port = 0;    to_port = 0;    protocol = "-1";  cidr_blocks = ["0.0.0.0/0"] }
  tags = local.common_tags
}

# ─── RDS PostgreSQL ──────────────────────────
resource "aws_db_subnet_group" "main" {
  name       = "${local.name_prefix}-db-subnet"
  subnet_ids = module.vpc.private_subnets
  tags       = local.common_tags
}

resource "aws_db_instance" "main" {
  identifier           = "${local.name_prefix}-db"
  engine               = "postgres"
  engine_version       = "15"
  instance_class       = "db.t3.medium"
  allocated_storage    = 50
  storage_type         = "gp3"
  db_name              = "rakconnect"
  username             = "rakadmin"
  password             = var.db_password
  db_subnet_group_name = aws_db_subnet_group.main.name
  vpc_security_group_ids = [aws_security_group.db.id]
  multi_az             = true
  backup_retention_period = 7
  skip_final_snapshot  = false
  final_snapshot_identifier = "${local.name_prefix}-db-final"
  tags = local.common_tags
}

# ─── S3 Buckets ──────────────────────────────
resource "aws_s3_bucket" "frontend" {
  bucket = "${local.name_prefix}-frontend"
  tags   = local.common_tags
}

resource "aws_s3_bucket" "documents" {
  bucket = "${local.name_prefix}-documents"
  tags   = local.common_tags
}

resource "aws_s3_bucket_server_side_encryption_configuration" "documents" {
  bucket = aws_s3_bucket.documents.id
  rule { apply_server_side_encryption_by_default { sse_algorithm = "AES256" } }
}

# ─── ECR Repository ──────────────────────────
resource "aws_ecr_repository" "api" {
  name                 = "${local.name_prefix}-api"
  image_tag_mutability = "MUTABLE"
  image_scanning_configuration { scan_on_push = true }
  tags = local.common_tags
}

# ─── ECS Cluster + Service ───────────────────
resource "aws_ecs_cluster" "main" {
  name = "${local.name_prefix}-cluster"
  setting { name = "containerInsights"; value = "enabled" }
  tags = local.common_tags
}

resource "aws_ecs_task_definition" "api" {
  family                   = "${local.name_prefix}-api"
  network_mode             = "awsvpc"
  requires_compatibilities = ["FARGATE"]
  cpu                      = "1024"
  memory                   = "2048"
  execution_role_arn       = aws_iam_role.ecs_execution.arn
  task_role_arn            = aws_iam_role.ecs_task.arn

  container_definitions = jsonencode([{
    name  = "api"
    image = "${aws_ecr_repository.api.repository_url}:latest"
    portMappings = [{ containerPort = 8080, protocol = "tcp" }]
    environment = [
      { name = "DATABASE_URL",    value = "postgresql+asyncpg://rakadmin:${var.db_password}@${aws_db_instance.main.endpoint}/rakconnect" },
      { name = "LLM_BASE_URL",    value = "http://${aws_instance.llm.private_ip}:8000/v1" },
      { name = "LLM_MODEL",       value = "meta-llama/Meta-Llama-3.1-70B-Instruct" },
      { name = "EMBEDDING_MODE",   value = "local" },
      { name = "CORS_ORIGINS",     value = "https://rakconnect.rakbank.ae" },
    ]
    logConfiguration = {
      logDriver = "awslogs"
      options = {
        "awslogs-group"         = "/ecs/${local.name_prefix}"
        "awslogs-region"        = var.aws_region
        "awslogs-stream-prefix" = "api"
      }
    }
  }])
  tags = local.common_tags
}

# ─── LLM GPU Instance ───────────────────────
resource "aws_instance" "llm" {
  ami                    = "ami-0a1b2c3d4e5f6g7h8"  # Deep Learning AMI - update for your region
  instance_type          = var.llm_instance
  subnet_id              = module.vpc.private_subnets[0]
  vpc_security_group_ids = [aws_security_group.llm.id]
  iam_instance_profile   = aws_iam_instance_profile.llm.name

  root_block_device {
    volume_size = 500
    volume_type = "gp3"
    iops        = 6000
    throughput  = 400
  }

  user_data = base64encode(<<-EOF
    #!/bin/bash
    pip install vllm
    cat > /etc/systemd/system/vllm.service << 'UNIT'
    [Unit]
    Description=vLLM Server
    After=network.target
    [Service]
    Type=simple
    User=ubuntu
    ExecStart=/usr/local/bin/python -m vllm.entrypoints.openai.api_server \
      --model meta-llama/Meta-Llama-3.1-70B-Instruct \
      --tensor-parallel-size 4 \
      --max-model-len 8192 \
      --port 8000 --host 0.0.0.0
    Restart=always
    [Install]
    WantedBy=multi-user.target
    UNIT
    systemctl enable vllm && systemctl start vllm
  EOF
  )

  tags = merge(local.common_tags, { Name = "${local.name_prefix}-llm" })
}

# ─── IAM Roles ───────────────────────────────
resource "aws_iam_role" "ecs_execution" {
  name = "${local.name_prefix}-ecs-exec"
  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{ Action = "sts:AssumeRole", Effect = "Allow", Principal = { Service = "ecs-tasks.amazonaws.com" } }]
  })
  tags = local.common_tags
}

resource "aws_iam_role_policy_attachment" "ecs_exec_policy" {
  role       = aws_iam_role.ecs_execution.name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AmazonECSTaskExecutionRolePolicy"
}

resource "aws_iam_role" "ecs_task" {
  name = "${local.name_prefix}-ecs-task"
  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{ Action = "sts:AssumeRole", Effect = "Allow", Principal = { Service = "ecs-tasks.amazonaws.com" } }]
  })
  tags = local.common_tags
}

resource "aws_iam_role" "llm" {
  name = "${local.name_prefix}-llm"
  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{ Action = "sts:AssumeRole", Effect = "Allow", Principal = { Service = "ec2.amazonaws.com" } }]
  })
  tags = local.common_tags
}

resource "aws_iam_instance_profile" "llm" {
  name = "${local.name_prefix}-llm"
  role = aws_iam_role.llm.name
}

# ─── Outputs ─────────────────────────────────
output "rds_endpoint"     { value = aws_db_instance.main.endpoint }
output "ecr_repo"         { value = aws_ecr_repository.api.repository_url }
output "llm_private_ip"   { value = aws_instance.llm.private_ip }
output "frontend_bucket"  { value = aws_s3_bucket.frontend.id }
output "ecs_cluster"      { value = aws_ecs_cluster.main.name }
