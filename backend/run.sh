#!/bin/bash
# Atoms-Demo Backend Startup Script
# Usage: ./run.sh [docker|local]

set -e

MODE=${1:-local}

if [ "$MODE" = "docker" ]; then
    echo "Starting Atoms-Demo Backend with Docker..."
    docker-compose up -d --build
    echo "Backend is running at http://localhost:8000"
    echo "API docs at http://localhost:8000/docs"
else
    echo "Starting Atoms-Demo Backend locally..."
    
    # Check Python version
    if command -v python3.11 &> /dev/null; then
        PYTHON=python3.11
    elif command -v python3 &> /dev/null; then
        PYTHON=python3
    else
        echo "Error: Python 3 not found"
        exit 1
    fi
    
    # Install dependencies if needed
    if [ ! -d "venv" ]; then
        echo "Creating virtual environment..."
        $PYTHON -m venv venv
        source venv/bin/activate
        pip install -r requirements.txt
    else
        source venv/bin/activate
    fi
    
    # Create data directory
    mkdir -p data
    
    # Copy .env.example if .env doesn't exist
    if [ ! -f ".env" ]; then
        cp .env.example .env
        echo "Created .env from .env.example - please configure your LLM API key"
    fi
    
    # Start the server
    echo "Starting server at http://localhost:8000"
    echo "API docs at http://localhost:8000/docs"
    uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
fi
