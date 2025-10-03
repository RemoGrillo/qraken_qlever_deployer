#!/bin/bash

echo "=========================================="
echo "QLEVER DOCKER STATUS CHECK"
echo "=========================================="
echo ""

echo "1. CHECKING RUNNING CONTAINERS:"
echo "----------------------------------------"
docker ps | grep -E "qlever|dataset" || echo "No QLever containers running"
echo ""

echo "2. CHECKING ALL CONTAINERS (including stopped):"
echo "----------------------------------------"
docker ps -a | grep -E "qlever|dataset" || echo "No QLever containers found"
echo ""

echo "3. CHECKING LATEST QLEVER CONTAINER LOGS:"
echo "----------------------------------------"
# Find the most recent QLever container
CONTAINER_ID=$(docker ps -a --format "{{.ID}} {{.Image}}" | grep qlever | head -1 | awk '{print $1}')

if [ ! -z "$CONTAINER_ID" ]; then
    echo "Container ID: $CONTAINER_ID"
    echo "Last 50 lines of logs:"
    docker logs --tail 50 "$CONTAINER_ID" 2>&1
else
    echo "No QLever container found"
fi
echo ""

echo "4. TESTING PORT 7001:"
echo "----------------------------------------"
nc -zv localhost 7001 2>&1 || echo "Port 7001 is not accessible"
echo ""

echo "5. TRYING DIRECT CURL TO PORT 7001:"
echo "----------------------------------------"
curl -s -o /dev/null -w "HTTP Response: %{http_code}\n" http://localhost:7001/ 2>&1 || echo "Cannot reach http://localhost:7001"
echo ""

echo "6. CHECKING DOCKER NETWORK:"
echo "----------------------------------------"
docker network ls
echo ""

echo "7. IF CONTAINER IS RUNNING, CHECK ITS NETWORK:"
echo "----------------------------------------"
if [ ! -z "$CONTAINER_ID" ]; then
    docker inspect "$CONTAINER_ID" | grep -A 10 "NetworkMode"
fi

echo ""
echo "=========================================="
echo "END OF STATUS CHECK"
echo "=========================================="
