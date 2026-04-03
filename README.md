# RakConnect — Real Contact Center AI Chatbot

## Project Structure

```
rakconnect-real/
├── frontend/                # React + Vite frontend
│   ├── src/
│   │   ├── components/      # UI components
│   │   ├── hooks/           # React hooks
│   │   ├── lib/             # API client, utilities
│   │   ├── pages/           # Page components
│   │   └── App.jsx          # Root component
│   ├── package.json
│   ├── vite.config.js
│   └── index.html
├── backend/                 # Python FastAPI backend
│   ├── app/
│   │   ├── api/             # Route handlers
│   │   ├── core/            # Config, DB, security
│   │   ├── services/        # Business logic (RAG, PDF, LLM)
│   │   └── models/          # Pydantic models
│   ├── requirements.txt
│   ├── Dockerfile
│   └── main.py
├── infra/                   # Infrastructure as Code
│   ├── terraform/           # AWS resources
│   ├── docker/              # Docker compose for local dev
│   └── scripts/             # Deployment scripts
└── docs/                    # Documentation
    └── DEPLOYMENT.md        # Full AWS deployment guide
```

## Quick Start (Local Development)

```bash
# 1. Backend
cd backend
python -m venv venv && source venv/bin/activate
pip install -r requirements.txt
cp .env.example .env  # Edit with your settings
uvicorn main:app --reload --port 8000

# 2. Frontend
cd frontend
npm install
cp .env.example .env  # Edit API URL
npm run dev
```

## Deployment
See `docs/DEPLOYMENT.md` for complete AWS deployment instructions.
