#!/bin/bash

echo "=========================================="
echo "FINAL TEST: QLEVER WITH ENTRYPOINT OVERRIDE"
echo "=========================================="
echo ""

# Clean up any existing containers
echo "1. CLEANING UP OLD CONTAINERS..."
docker ps -a | grep qlever | awk '{print $1}' | xargs -r docker rm -f 2>/dev/null || true

# Create a test directory
TEST_DIR="/tmp/qlever_final_test_$$"
mkdir -p "$TEST_DIR"

# Create a minimal test TTL file
echo "2. CREATING TEST DATA..."
cat > "$TEST_DIR/input.ttl" << 'EOF'
@prefix ex: <http://example.org/> .
ex:subject1 ex:predicate1 ex:object1 .
ex:subject2 ex:predicate2 ex:object2 .
ex:subject3 ex:predicate3 ex:object3 .
EOF

# Create settings.json
cat > "$TEST_DIR/testindex.settings.json" << 'EOF'
{
  "prefixes-external": [],
  "ascii-prefixes-only": false,
  "num-triples-per-batch": 100000
}
EOF

echo "Files created:"
ls -la "$TEST_DIR"

echo ""
echo "3. TESTING INDEX BUILD WITH ENTRYPOINT OVERRIDE..."
docker run --rm \
  -u $(id -u):$(id -g) \
  -v "$TEST_DIR:/data" \
  -w /data \
  --entrypoint /bin/bash \
  adfreiburg/qlever \
  -c "cat /data/input.ttl | /qlever/IndexBuilderMain --index-basename /data/testindex --settings-file /data/testindex.settings.json --file-format ttl --only-pso-and-pos-permutations 2>&1"

echo ""
echo "4. CHECKING INDEX FILES CREATED..."
ls -la "$TEST_DIR"/testindex.* 2>/dev/null || echo "No index files found!"

if ls "$TEST_DIR"/testindex.* 1> /dev/null 2>&1; then
  echo "✅ Index files created successfully!"
  
  echo ""
  echo "5. TESTING SERVER START WITH ENTRYPOINT OVERRIDE..."
  docker run -d --rm \
    -u $(id -u):$(id -g) \
    -v "$TEST_DIR:/data" \
    -w /data \
    -p 7002:7002 \
    --name qlever_final_test \
    --entrypoint /qlever/ServerMain \
    adfreiburg/qlever \
    --index-basename /data/testindex \
    --num-threads 4 \
    --port 7002 \
    --timeout 30s \
    --memory-for-queries 1G \
    --cache-max-size 1G

  echo "Waiting 5 seconds for server to start..."
  sleep 5

  echo ""
  echo "6. CHECKING IF SERVER IS RUNNING..."
  if docker ps | grep qlever_final_test; then
    echo "✅ Server is running!"
    
    echo ""
    echo "7. TESTING SERVER QUERY..."
    curl -s "http://localhost:7002/?query=SELECT%20*%20WHERE%20%7B%20%3Fs%20%3Fp%20%3Fo%20%7D%20LIMIT%201" | head -20
    
    echo ""
    echo "8. STOPPING TEST SERVER..."
    docker stop qlever_final_test 2>/dev/null
  else
    echo "❌ Server is not running!"
  fi
else
  echo "❌ Index build failed - skipping server test"
fi

echo ""
echo "9. CLEANING UP..."
rm -rf "$TEST_DIR"

echo ""
echo "=========================================="
echo "TEST COMPLETE"
echo "=========================================="
