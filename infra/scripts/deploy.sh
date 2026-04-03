#!/bin/bash
set -euo pipefail

# ═══════════════════════════════════════════════
# RakConnect — AWS Deployment Script
# ═══════════════════════════════════════════════

REGION="me-south-1"
PROJECT="rakconnect"
ENV="prod"
PREFIX="${PROJECT}-${ENV}"

echo "═══════════════════════════════════════"
echo "  RakConnect AWS Deployment"
echo "═══════════════════════════════════════"

# ─── Step 1: Infrastructure ──────────────────
deploy_infra() {
    echo "▸ [1/6] Deploying infrastructure with Terraform..."
    cd infra/terraform
    terraform init
    terraform plan -var="db_password=${DB_PASSWORD}" -out=plan.tfplan
    terraform apply plan.tfplan
    
    # Export outputs
    export RDS_ENDPOINT=$(terraform output -raw rds_endpoint)
    export ECR_REPO=$(terraform output -raw ecr_repo)
    export LLM_IP=$(terraform output -raw llm_private_ip)
    export FRONTEND_BUCKET=$(terraform output -raw frontend_bucket)
    export ECS_CLUSTER=$(terraform output -raw ecs_cluster)
    cd ../..
    echo "  ✓ Infrastructure deployed"
}

# ─── Step 2: Build & Push Backend ────────────
deploy_backend() {
    echo "▸ [2/6] Building and pushing backend..."
    cd backend
    
    # Login to ECR
    aws ecr get-login-password --region $REGION | \
        docker login --username AWS --password-stdin $ECR_REPO
    
    # Build and push
    docker build -t ${PREFIX}-api .
    docker tag ${PREFIX}-api:latest ${ECR_REPO}:latest
    docker push ${ECR_REPO}:latest
    
    cd ..
    echo "  ✓ Backend image pushed to ECR"
}

# ─── Step 3: Deploy Backend to ECS ───────────
deploy_ecs() {
    echo "▸ [3/6] Deploying backend to ECS Fargate..."
    aws ecs update-service \
        --cluster ${PREFIX}-cluster \
        --service ${PREFIX}-api \
        --force-new-deployment \
        --region $REGION
    
    echo "  Waiting for deployment to stabilize..."
    aws ecs wait services-stable \
        --cluster ${PREFIX}-cluster \
        --services ${PREFIX}-api \
        --region $REGION
    
    echo "  ✓ Backend deployed to ECS"
}

# ─── Step 4: Build & Deploy Frontend ─────────
deploy_frontend() {
    echo "▸ [4/6] Building and deploying frontend..."
    cd frontend
    
    # Set production API URL
    echo "VITE_API_URL=https://api.rakconnect.rakbank.ae" > .env.production
    
    npm ci
    npm run build
    
    # Upload to S3
    aws s3 sync dist/ s3://${FRONTEND_BUCKET}/ \
        --delete \
        --cache-control "max-age=31536000" \
        --exclude "index.html"
    
    aws s3 cp dist/index.html s3://${FRONTEND_BUCKET}/index.html \
        --cache-control "no-cache"
    
    cd ..
    echo "  ✓ Frontend deployed to S3"
}

# ─── Step 5: Invalidate CloudFront ───────────
invalidate_cdn() {
    echo "▸ [5/6] Invalidating CloudFront cache..."
    if [ -n "${CF_DISTRIBUTION_ID:-}" ]; then
        aws cloudfront create-invalidation \
            --distribution-id $CF_DISTRIBUTION_ID \
            --paths "/*"
        echo "  ✓ CDN cache invalidated"
    else
        echo "  ⚠ CF_DISTRIBUTION_ID not set, skipping"
    fi
}

# ─── Step 6: Health Check ────────────────────
health_check() {
    echo "▸ [6/6] Running health checks..."
    API_URL="${API_URL:-https://api.rakconnect.rakbank.ae}"
    
    for i in {1..5}; do
        if curl -sf "${API_URL}/api/health" > /dev/null 2>&1; then
            echo "  ✓ API is healthy"
            curl -s "${API_URL}/api/health" | python3 -m json.tool
            break
        fi
        echo "  Attempt $i/5 — waiting 10s..."
        sleep 10
    done
}

# ─── Run ─────────────────────────────────────
case "${1:-all}" in
    infra)    deploy_infra ;;
    backend)  deploy_backend && deploy_ecs ;;
    frontend) deploy_frontend && invalidate_cdn ;;
    health)   health_check ;;
    all)
        deploy_infra
        deploy_backend
        deploy_ecs
        deploy_frontend
        invalidate_cdn
        health_check
        echo ""
        echo "═══════════════════════════════════════"
        echo "  ✓ Deployment complete!"
        echo "═══════════════════════════════════════"
        ;;
    *)
        echo "Usage: $0 {infra|backend|frontend|health|all}"
        exit 1
        ;;
esac
