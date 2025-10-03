#!/bin/bash

echo "=========================================="
echo "DEBUG: QLEVER INDEX BUILD"
echo "=========================================="
echo ""

# Create a test directory
TEST_DIR="/tmp/qlever_debug_$$"
mkdir -p "$TEST_DIR"

# Create a minimal test TTL file
echo "Creating test data..."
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

echo "Files created:"
ls -la "$TEST_DIR"

echo ""
echo "=========================================="
echo "ATTEMPT 1: Using -f for file input"
echo "=========================================="
docker run --rm \
  -u $(id -u):$(id -g) \
  -v "$TEST_DIR:/data" \
  -w /data \
  adfreiburg/qlever \
  IndexBuilderMain -f /data/test.ttl -i /data/testindex -s /data/test.settings.json -F ttl --only-pso-and-pos-permutations

echo ""
echo "Files after attempt 1:"
ls -la "$TEST_DIR"

echo ""
echo "=========================================="
echo "ATTEMPT 2: Without --only-pso-and-pos-permutations"
echo "=========================================="
docker run --rm \
  -u $(id -u):$(id -g) \
  -v "$TEST_DIR:/data" \
  -w /data \
  adfreiburg/qlever \
  IndexBuilderMain -f /data/test.ttl -i /data/testindex2 -s /data/test.settings.json -F ttl

echo ""
echo "Files after attempt 2:"
ls -la "$TEST_DIR"

echo ""
echo "=========================================="
echo "ATTEMPT 3: Using stdin with cat"
echo "=========================================="
docker run --rm \
  -u $(id -u):$(id -g) \
  -v "$TEST_DIR:/data" \
  -w /data \
  adfreiburg/qlever \
  /bin/bash -c "cat /data/test.ttl | IndexBuilderMain -i /data/testindex3 -s /data/test.settings.json -F ttl -f -"

echo ""
echo "Files after attempt 3:"
ls -la "$TEST_DIR"

echo ""
echo "=========================================="
echo "ATTEMPT 4: Show help to see correct usage"
echo "=========================================="
docker run --rm \
  adfreiburg/qlever \
  IndexBuilderMain --help 2>&1 | head -50

# Clean up
rm -rf "$TEST_DIR"

echo ""
echo "=========================================="
echo "DEBUG COMPLETE"
echo "=========================================="
