#!/bin/bash

echo "=========================================="
echo "TESTING QLEVER DOCKER FIX"
echo "=========================================="
echo ""

# Clean up any existing containers
echo "1. CLEANING UP OLD CONTAINERS..."
docker ps -a | grep qlever | awk '{print $1}' | xargs -r docker rm -f 2>/dev/null

# Create a test directory
TEST_DIR="/tmp/qlever_test_$$"
mkdir -p "$TEST_DIR"

# Create a minimal test TTL file
echo "2. CREATING TEST DATA..."
cat > "$TEST_DIR/test.ttl" << 'EOF'
@prefix ex: <http://example.org/> .
ex:subject1 ex:predicate1 ex:object1 .
ex:subject2 ex:predicate2 ex:object2 .
ex:subject3 ex:predicate3 ex:object3 .
EOF

# Create settings.json
cat > "$TEST_DIR/test.settings.json" << 'EOF'
{
  "prefixes-external": [],
  "ascii-prefixes-only": false,
  "num-triples-per-batch": 100000
}
EOF

echo "3. TESTING INDEX BUILD..."
docker run --rm \
  -u $(id -u):$(id -g) \
  -v "$TEST_DIR:/data" \
  -w /data \
  adfreiburg/qlever \
  /bin/bash -c "IndexBuilderMain -f /data/test.ttl -i /data/testindex -s /data/test.settings.json -F ttl --only-pso-and-pos-permutations 2>&1"

echo ""
echo "4. CHECKING INDEX FILES CREATED..."
ls -la "$TEST_DIR"/testindex.* 2>/dev/null || echo "No index files found!"

echo ""
echo "5. TESTING SERVER START..."
docker run -d --rm \
  -u $(id -u):$(id -g) \
  -v "$TEST_DIR:/data" \
  -w /data \
  -p 7002:7002 \
  --name qlever_test_server \
  adfreiburg/qlever \
  ServerMain -i /data/testindex -j 4 -p 7002 --timeout 30s --memory-for-queries 1G --cache-max-size 1G

echo "Waiting 5 seconds for server to start..."
sleep 5

echo ""
echo "6. CHECKING IF SERVER IS RUNNING..."
docker ps | grep qlever_test_server || echo "Server is not running!"

echo ""
echo "7. TESTING SERVER QUERY..."
curl -s "http://localhost:7002/?query=SELECT%20*%20WHERE%20%7B%20%3Fs%20%3Fp%20%3Fo%20%7D%20LIMIT%201" | head -20

echo ""
echo "8. CLEANING UP..."
docker stop qlever_test_server 2>/dev/null
rm -rf "$TEST_DIR"

echo ""
echo "=========================================="
echo "TEST COMPLETE"
echo "=========================================="
