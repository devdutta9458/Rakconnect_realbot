# RakConnect — Complete AWS Deployment Guide
## Self-Hosted LLM · Zero AI Token Cost · UAE Data Residency

---

## Table of Contents
1. Prerequisites
2. Architecture Overview
3. Local Development Setup
4. Phase 1: AWS Foundation (VPC, IAM, S3)
5. Phase 2: Database (RDS PostgreSQL)
6. Phase 3: Self-Hosted LLM (GPU Instance + vLLM)
7. Phase 4: Backend Deployment (ECS Fargate)
8. Phase 5: Frontend Deployment (S3 + CloudFront)
9. Phase 6: DNS, SSL, and Domain Setup
10. Phase 7: CI/CD Pipeline
11. Phase 8: Monitoring and Alerts
12. Phase 9: Security Hardening
13. Cost Summary
14. Troubleshooting

---

## 1. Prerequisites

**AWS Account Requirements:**
- AWS account with `me-south-1` (Bahrain) region enabled for UAE data residency
- IAM user with AdministratorAccess (or scoped policies for: EC2, ECS, ECR, RDS, S3, CloudFront, IAM, VPC)
- AWS CLI v2 installed and configured: `aws configure --region me-south-1`
- Quota request: `g5.12xlarge` or `g5.48xlarge` GPU instances (submit via AWS Support Console → Service Quotas → EC2 → Running On-Demand G and VT instances)

**Tools Required:**
```bash
# Install all tools
brew install awscli terraform docker node python@3.11  # macOS
# or
sudo apt install awscli terraform docker.io nodejs python3.11  # Ubuntu

# Verify
aws --version        # 2.x
terraform --version  # 1.5+
docker --version     # 24+
node --version       # 20+
python3 --version    # 3.11+
```

**Accounts Needed:**
- HuggingFace account + access token (for downloading Llama model): https://huggingface.co/settings/tokens
- Request access to Llama 3.1: https://huggingface.co/meta-llama/Meta-Llama-3.1-70B-Instruct

---

## 2. Architecture Overview

```
Internet
    │
    ▼
CloudFront (CDN) ──► S3 (React frontend)
    │
    ▼
Application Load Balancer
    │
    ▼
ECS Fargate (Backend API)
    │
    ├──► RDS PostgreSQL (sessions, analytics, metadata)
    │
    ├──► FAISS on EFS (vector embeddings, persisted)
    │
    └──► EC2 g5 GPU Instance
         ├── vLLM (Llama 3.1 70B) on port 8000
         └── Embedding model (BGE-large) loaded in API process
```

**Data Flow for a Query:**
1. Agent types question in React frontend
2. Frontend calls `POST /api/query` on ECS backend
3. Backend embeds the query using local BGE model
4. FAISS searches for top-5 matching PDF chunks
5. Chunks + query sent to vLLM (Llama) on GPU instance
6. LLM generates answer → returned to frontend
7. Query logged to RDS for analytics

---

## 3. Local Development Setup

```bash
# Clone the project
git clone <repo-url>
cd rakconnect-real

# Option A: Docker Compose (recommended)
export HF_TOKEN=hf_your_token_here
cd infra/docker
docker compose up -d

# Wait for services to be ready (~5 min for LLM model download on first run)
# Frontend: http://localhost:3000
# Backend:  http://localhost:8080
# LLM API:  http://localhost:8000

# Option B: Manual setup
# Terminal 1 — Database
docker run -d --name rakconnect-db -p 5432:5432 \
  -e POSTGRES_DB=rakconnect \
  -e POSTGRES_USER=rakadmin \
  -e POSTGRES_PASSWORD=dev_password \
  postgres:15-alpine

# Terminal 2 — Backend
cd backend
python -m venv venv && source venv/bin/activate
pip install -r requirements.txt
cp .env.example .env  # Edit DATABASE_URL, set LLM_BASE_URL
uvicorn main:app --reload --port 8080

# Terminal 3 — Frontend
cd frontend
npm install
echo "VITE_API_URL=http://localhost:8080" > .env
npm run dev

# Terminal 4 — LLM (requires GPU, or use CPU for testing with small model)
pip install vllm
python -m vllm.entrypoints.openai.api_server \
  --model meta-llama/Meta-Llama-3.1-8B-Instruct \
  --max-model-len 4096 --port 8000

# Test health
curl http://localhost:8080/api/health
```

---

## 4. Phase 1: AWS Foundation

### 4.1 Create Terraform State Bucket
```bash
aws s3 mb s3://rakconnect-terraform-state --region me-south-1
aws s3api put-bucket-versioning \
  --bucket rakconnect-terraform-state \
  --versioning-configuration Status=Enabled
```

### 4.2 Deploy Infrastructure
```bash
cd infra/terraform

# Initialize
terraform init

# Create a terraform.tfvars file
cat > terraform.tfvars << 'EOF'
aws_region   = "me-south-1"
project      = "rakconnect"
environment  = "prod"
db_password  = "YourStrongPasswordHere123!"
llm_instance = "g5.12xlarge"  # 4x A10G GPUs, good for 70B model
EOF

# Preview changes
terraform plan

# Apply (takes ~15 minutes)
terraform apply

# Save outputs
terraform output -json > ../outputs.json
```

This creates: VPC with public/private subnets, security groups, RDS PostgreSQL, S3 buckets, ECR repository, ECS cluster, GPU EC2 instance for LLM, and all IAM roles.

---

## 5. Phase 2: Database

The RDS instance is created by Terraform. Now initialize the schema:

```bash
# Get the RDS endpoint
RDS_ENDPOINT=$(terraform -chdir=infra/terraform output -raw rds_endpoint)

# Connect and create tables (the backend auto-creates on startup,
# but you can manually verify)
psql "postgresql://rakadmin:YourPassword@${RDS_ENDPOINT}/rakconnect"

# Verify tables exist
\dt
# Should show: documents, knowledge_chunks, chat_sessions, chat_messages, search_analytics
```

---

## 6. Phase 3: Self-Hosted LLM

This is the core of the zero-token-cost architecture.

### 6.1 SSH into GPU Instance
```bash
LLM_IP=$(terraform -chdir=infra/terraform output -raw llm_private_ip)

# You need a bastion host or VPN to reach private subnet
# Option: Use AWS Systems Manager Session Manager (no SSH key needed)
INSTANCE_ID=$(aws ec2 describe-instances \
  --filters "Name=tag:Name,Values=rakconnect-prod-llm" \
  --query "Reservations[0].Instances[0].InstanceId" --output text)

aws ssm start-session --target $INSTANCE_ID
```

### 6.2 Install and Configure vLLM
```bash
# On the GPU instance
sudo su - ubuntu

# Install vLLM
pip install vllm

# Login to HuggingFace (for gated model access)
huggingface-cli login --token hf_your_token_here

# Test with a quick run first
python -m vllm.entrypoints.openai.api_server \
  --model meta-llama/Meta-Llama-3.1-70B-Instruct \
  --tensor-parallel-size 4 \
  --max-model-len 8192 \
  --port 8000 \
  --host 0.0.0.0
# First run downloads ~140GB model, takes 30-60 min

# Once confirmed working, set up as a service
sudo tee /etc/systemd/system/vllm.service > /dev/null << 'EOF'
[Unit]
Description=vLLM Inference Server
After=network.target

[Service]
Type=simple
User=ubuntu
Environment=HUGGING_FACE_HUB_TOKEN=hf_your_token
WorkingDirectory=/home/ubuntu
ExecStart=/home/ubuntu/.local/bin/python -m vllm.entrypoints.openai.api_server \
  --model meta-llama/Meta-Llama-3.1-70B-Instruct \
  --tensor-parallel-size 4 \
  --max-model-len 8192 \
  --gpu-memory-utilization 0.9 \
  --port 8000 \
  --host 0.0.0.0
Restart=always
RestartSec=30

[Install]
WantedBy=multi-user.target
EOF

sudo systemctl daemon-reload
sudo systemctl enable vllm
sudo systemctl start vllm
sudo systemctl status vllm
```

### 6.3 Verify LLM is Working
```bash
# From within the VPC (or via bastion)
curl http://${LLM_IP}:8000/v1/models
# Should return the model name

# Test a completion
curl http://${LLM_IP}:8000/v1/chat/completions \
  -H "Content-Type: application/json" \
  -d '{
    "model": "meta-llama/Meta-Llama-3.1-70B-Instruct",
    "messages": [{"role": "user", "content": "What is RAKBANK?"}],
    "max_tokens": 100
  }'
```

### 6.4 GPU Instance Size Guide

| Model | Instance | GPUs | VRAM | Monthly Cost | Quality |
|-------|----------|------|------|-------------|---------|
| Llama 3.1 8B | g5.2xlarge | 1x A10G | 24GB | ~$600 | Good |
| Llama 3.1 70B | g5.12xlarge | 4x A10G | 96GB | ~$2,400 | Excellent |
| Llama 3.1 70B | g5.48xlarge | 8x A10G | 192GB | ~$3,800 | Excellent + fast |
| Mixtral 8x7B | g5.12xlarge | 4x A10G | 96GB | ~$2,400 | Very Good |

**Recommendation:** Start with `g5.12xlarge` for Llama 70B. Upgrade to `g5.48xlarge` if you need faster response times under heavy load.

---

## 7. Phase 4: Backend Deployment

### 7.1 Build and Push Docker Image
```bash
cd backend

# Get ECR login
ECR_REPO=$(terraform -chdir=../infra/terraform output -raw ecr_repo)
aws ecr get-login-password --region me-south-1 | \
  docker login --username AWS --password-stdin $ECR_REPO

# Build for linux/amd64
docker build --platform linux/amd64 -t rakconnect-api .
docker tag rakconnect-api:latest ${ECR_REPO}:latest
docker push ${ECR_REPO}:latest
```

### 7.2 Create ECS Service
```bash
# Create ALB
ALB_ARN=$(aws elbv2 create-load-balancer \
  --name rakconnect-api-alb \
  --subnets subnet-pub1 subnet-pub2 \
  --security-groups sg-alb \
  --scheme internet-facing \
  --query "LoadBalancers[0].LoadBalancerArn" --output text)

# Create target group
TG_ARN=$(aws elbv2 create-target-group \
  --name rakconnect-api-tg \
  --protocol HTTP --port 8080 \
  --vpc-id vpc-xxx \
  --target-type ip \
  --health-check-path "/api/health" \
  --query "TargetGroups[0].TargetGroupArn" --output text)

# Create listener
aws elbv2 create-listener \
  --load-balancer-arn $ALB_ARN \
  --protocol HTTPS --port 443 \
  --certificates CertificateArn=arn:aws:acm:... \
  --default-actions Type=forward,TargetGroupArn=$TG_ARN

# Create ECS service
aws ecs create-service \
  --cluster rakconnect-prod-cluster \
  --service-name rakconnect-prod-api \
  --task-definition rakconnect-prod-api \
  --desired-count 2 \
  --launch-type FARGATE \
  --network-configuration '{
    "awsvpcConfiguration": {
      "subnets": ["subnet-priv1", "subnet-priv2"],
      "securityGroups": ["sg-api"],
      "assignPublicIp": "DISABLED"
    }
  }' \
  --load-balancers '[{
    "targetGroupArn": "'$TG_ARN'",
    "containerName": "api",
    "containerPort": 8080
  }]'
```

### 7.3 Create EFS for FAISS Persistence
```bash
# FAISS index needs to persist across container restarts
EFS_ID=$(aws efs create-file-system \
  --performance-mode generalPurpose \
  --throughput-mode bursting \
  --encrypted \
  --tags Key=Name,Value=rakconnect-faiss \
  --query "FileSystemId" --output text)

# Create mount targets in private subnets
aws efs create-mount-target \
  --file-system-id $EFS_ID \
  --subnet-id subnet-priv1 \
  --security-groups sg-api

# Add EFS volume to ECS task definition (update task def JSON)
# Mount path: /app/faiss_index
```

---

## 8. Phase 5: Frontend Deployment

```bash
cd frontend

# Production env
echo "VITE_API_URL=https://api.rakconnect.rakbank.ae" > .env.production

# Build
npm ci
npm run build

# Deploy to S3
BUCKET=$(terraform -chdir=../infra/terraform output -raw frontend_bucket)

aws s3 sync dist/ s3://${BUCKET}/ \
  --delete \
  --cache-control "max-age=31536000" \
  --exclude "index.html"

aws s3 cp dist/index.html s3://${BUCKET}/index.html \
  --cache-control "no-cache, no-store, must-revalidate"
```

---

## 9. Phase 6: DNS, SSL, Domain

### 9.1 SSL Certificates
```bash
# Certificate for frontend (must be in us-east-1 for CloudFront)
aws acm request-certificate \
  --domain-name rakconnect.rakbank.ae \
  --validation-method DNS \
  --region us-east-1

# Certificate for API (in me-south-1)
aws acm request-certificate \
  --domain-name api.rakconnect.rakbank.ae \
  --validation-method DNS \
  --region me-south-1

# Add DNS validation records as shown in ACM console
```

### 9.2 CloudFront Distribution
```bash
aws cloudfront create-distribution \
  --distribution-config '{
    "CallerReference": "rakconnect-'$(date +%s)'",
    "Origins": {
      "Quantity": 1,
      "Items": [{
        "Id": "S3-frontend",
        "DomainName": "'${BUCKET}'.s3.me-south-1.amazonaws.com",
        "S3OriginConfig": {"OriginAccessIdentity": ""}
      }]
    },
    "DefaultCacheBehavior": {
      "TargetOriginId": "S3-frontend",
      "ViewerProtocolPolicy": "redirect-to-https",
      "ForwardedValues": {"QueryString": false, "Cookies": {"Forward": "none"}},
      "MinTTL": 0, "DefaultTTL": 86400, "MaxTTL": 31536000,
      "Compress": true
    },
    "Aliases": {"Quantity": 1, "Items": ["rakconnect.rakbank.ae"]},
    "ViewerCertificate": {
      "ACMCertificateArn": "arn:aws:acm:us-east-1:...",
      "SSLSupportMethod": "sni-only",
      "MinimumProtocolVersion": "TLSv1.2_2021"
    },
    "DefaultRootObject": "index.html",
    "CustomErrorResponses": {
      "Quantity": 1,
      "Items": [{"ErrorCode": 404, "ResponseCode": 200, "ResponsePagePath": "/index.html", "ErrorCachingMinTTL": 300}]
    },
    "Enabled": true,
    "Comment": "RakConnect Frontend"
  }'
```

### 9.3 DNS Records
```
# In your DNS provider (Route 53 or RAKBANK's DNS):
rakconnect.rakbank.ae          CNAME  → d1234567.cloudfront.net
api.rakconnect.rakbank.ae      CNAME  → rakconnect-api-alb-1234.me-south-1.elb.amazonaws.com
```

---

## 10. Phase 7: CI/CD Pipeline

### GitHub Actions Workflow
Create `.github/workflows/deploy.yml`:

```yaml
name: Deploy RakConnect
on:
  push:
    branches: [main]

env:
  AWS_REGION: me-south-1
  ECR_REPO: ${{ secrets.ECR_REPO }}

jobs:
  deploy-backend:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: aws-actions/configure-aws-credentials@v4
        with:
          aws-access-key-id: ${{ secrets.AWS_ACCESS_KEY_ID }}
          aws-secret-access-key: ${{ secrets.AWS_SECRET_ACCESS_KEY }}
          aws-region: me-south-1
      - uses: aws-actions/amazon-ecr-login@v2
      - name: Build and push
        run: |
          cd backend
          docker build -t $ECR_REPO:latest .
          docker push $ECR_REPO:latest
      - name: Deploy to ECS
        run: |
          aws ecs update-service \
            --cluster rakconnect-prod-cluster \
            --service rakconnect-prod-api \
            --force-new-deployment

  deploy-frontend:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: 20 }
      - uses: aws-actions/configure-aws-credentials@v4
        with:
          aws-access-key-id: ${{ secrets.AWS_ACCESS_KEY_ID }}
          aws-secret-access-key: ${{ secrets.AWS_SECRET_ACCESS_KEY }}
          aws-region: me-south-1
      - name: Build and deploy
        run: |
          cd frontend
          echo "VITE_API_URL=https://api.rakconnect.rakbank.ae" > .env.production
          npm ci && npm run build
          aws s3 sync dist/ s3://${{ secrets.FRONTEND_BUCKET }}/ --delete
          aws cloudfront create-invalidation \
            --distribution-id ${{ secrets.CF_DIST_ID }} --paths "/*"
```

---

## 11. Phase 8: Monitoring

### CloudWatch Alarms
```bash
# LLM server health
aws cloudwatch put-metric-alarm \
  --alarm-name "RakConnect-LLM-Unhealthy" \
  --namespace "RakConnect" \
  --metric-name "LLMHealthCheck" \
  --statistic Minimum \
  --period 60 --threshold 1 \
  --comparison-operator LessThanThreshold \
  --evaluation-periods 3 \
  --alarm-actions arn:aws:sns:me-south-1:ACCOUNT:rakconnect-alerts

# API latency
aws cloudwatch put-metric-alarm \
  --alarm-name "RakConnect-API-HighLatency" \
  --namespace "AWS/ApplicationELB" \
  --metric-name "TargetResponseTime" \
  --statistic p95 --period 300 --threshold 15 \
  --comparison-operator GreaterThanThreshold

# ECS CPU
aws cloudwatch put-metric-alarm \
  --alarm-name "RakConnect-ECS-HighCPU" \
  --namespace "AWS/ECS" \
  --metric-name "CPUUtilization" \
  --statistic Average --period 300 --threshold 80 \
  --comparison-operator GreaterThanThreshold
```

### Application-Level Logging
The backend logs to CloudWatch via ECS awslogs driver. Key log queries:

```
# Slow queries (>10s)
fields @timestamp, @message
| filter @message like /response_time_ms/
| parse @message "response_time_ms=*" as latency
| filter latency > 10000

# Failed queries
fields @timestamp, @message
| filter @message like /ERROR/
| sort @timestamp desc
```

---

## 12. Phase 9: Security Hardening

### WAF (Web Application Firewall)
```bash
aws wafv2 create-web-acl \
  --name rakconnect-waf \
  --scope REGIONAL \
  --default-action '{"Allow":{}}' \
  --rules '[
    {"Name":"RateLimit","Priority":1,
     "Action":{"Block":{}},
     "Statement":{"RateBasedStatement":{"Limit":300,"AggregateKeyType":"IP"}},
     "VisibilityConfig":{"SampledRequestsEnabled":true,"CloudWatchMetricsEnabled":true,"MetricName":"RateLimit"}},
    {"Name":"AWSCommonRules","Priority":2,
     "OverrideAction":{"None":{}},
     "Statement":{"ManagedRuleGroupStatement":{"VendorName":"AWS","Name":"AWSManagedRulesCommonRuleSet"}},
     "VisibilityConfig":{"SampledRequestsEnabled":true,"CloudWatchMetricsEnabled":true,"MetricName":"CommonRules"}}
  ]'
```

### Encryption
- RDS: Encrypted at rest (default with AWS managed key)
- S3: Server-side encryption AES-256
- EFS: Encrypted at rest
- All traffic over HTTPS/TLS 1.2+
- GPU instance: Inside private subnet, no public IP

### Network Isolation
- LLM server: Private subnet only, accepts traffic only from API security group
- Database: Private subnet only, accepts only from API
- API: Private subnet, accessed via ALB in public subnet
- Frontend: Static files in S3, served via CloudFront

---

## 13. Cost Summary

### Monthly Estimates (USD)

| Component | Service | Spec | Cost |
|-----------|---------|------|------|
| LLM Server | EC2 g5.12xlarge | 4x A10G GPU, 192GB RAM | $2,400 |
| Backend | ECS Fargate | 2 tasks, 1 vCPU, 2GB each | $80 |
| Database | RDS PostgreSQL | db.t3.medium, Multi-AZ | $140 |
| CDN | CloudFront | ~1M requests/month | $10 |
| Storage | S3 (frontend + docs) | ~10GB | $5 |
| Networking | NAT Gateway + ALB | Fixed | $70 |
| Monitoring | CloudWatch | Logs + metrics | $20 |
| **TOTAL** | | | **~$2,725/month** |

### vs. API Token Pricing

| Volume | Anthropic API | Self-Hosted |
|--------|--------------|-------------|
| 10K queries/month | ~$150 | $2,725 (fixed) |
| 50K queries/month | ~$750 | $2,725 (fixed) |
| 100K queries/month | ~$1,500 | $2,725 (fixed) |
| 500K queries/month | ~$7,500 | $2,725 (fixed) |

**Break-even: ~180K queries/month** (~300 agents × 20 queries/day × 30 days).

### Cost Optimization Options
- **Reserved Instances:** 1-year RI for GPU instance saves ~30% → $1,680/month
- **Spot Instances:** Use spot for dev/staging LLM → 60-70% savings
- **Smaller Model:** Llama 8B on g5.2xlarge → $600/month (good enough for structured procedure lookups)
- **Auto-scaling ECS:** Scale down to 1 task during off-hours

---

## 14. Troubleshooting

### LLM Not Responding
```bash
# Check vLLM service status
ssh into instance → systemctl status vllm
# Check logs
journalctl -u vllm -f --no-pager -n 100

# Common issues:
# - Out of GPU memory: Reduce --max-model-len or use --gpu-memory-utilization 0.85
# - Model not downloaded: Check HF_TOKEN is set, model access approved
# - Port blocked: Verify security group allows 8000 from API SG
```

### PDF Upload Fails
```bash
# Check backend logs
aws logs tail /ecs/rakconnect-prod --follow

# Common issues:
# - File too large: Max 30MB, check in API
# - Scanned PDF (no text): Need OCR — add pytesseract to pipeline
# - Disk full: Check ECS task has enough ephemeral storage
```

### Slow Responses
```bash
# Check where time is spent:
# 1. Embedding: Should be <500ms (check model loaded in memory)
# 2. FAISS search: Should be <50ms
# 3. LLM generation: 2-10s depending on answer length
# 4. Network: API → LLM latency (should be <5ms within VPC)

# If LLM is slow:
# - Check GPU utilization: nvidia-smi (on LLM instance)
# - Increase tensor-parallel-size if more GPUs available
# - Reduce max_tokens in generation
```

### Database Connection Issues
```bash
# Test from ECS task
# Add to task def temporarily: command: ["python", "-c", "import asyncpg; ..."]

# Check security group allows 5432 from API SG
# Check RDS is in same VPC private subnets
# Check DATABASE_URL format: postgresql+asyncpg://user:pass@host:5432/dbname
```

---

## Quick Deploy Checklist

```
□ AWS account with me-south-1 access
□ GPU quota approved (g5 instances)
□ HuggingFace token + Llama access
□ terraform apply completed
□ RDS accessible, schema created
□ vLLM running on GPU instance
□ Backend image in ECR
□ ECS service running (2 tasks)
□ ALB health checks passing
□ Frontend built and in S3
□ CloudFront distribution active
□ DNS records configured
□ SSL certificates validated
□ WAF rules applied
□ CloudWatch alarms set
□ CI/CD pipeline connected
□ Test: upload PDF → ask question → get answer ✓
```
