# QLever Manager

A GUI application for managing local QLever SPARQL endpoints. Built with React and Node.js.

## Features

- 🚀 One-click QLever endpoint setup with Docker
- 🔄 **Multi-instance management** - Run multiple SPARQL endpoints simultaneously
- 📊 Real-time dashboard with resource monitoring (RAM, CPU, uptime)
- 📝 Integrated SPARQL query console
- 📜 Per-instance query history persistence
- 🗂️ Support for .nt and .ttl RDF files
- 🐳 Automatic Docker image management
- ⚡ Smart health checks with retry mechanism
- 💾 **Instance resurrection** - Stop/start instances without rebuilding indexes
- 🎯 Port management with automatic assignment
- 🔍 Individual instance monitoring and control

## Prerequisites

- [Node.js](https://nodejs.org/) (v18 or higher)
- [Docker Desktop](https://www.docker.com/products/docker-desktop) (running)
- npm or pnpm

**Note:** Docker must be running before starting the application. QLever will run in Docker containers for cross-platform compatibility.

### Platform Compatibility

- ✅ **x86_64/amd64**: Native Docker support
- ✅ **ARM64 (Apple Silicon M1/M2/M3)**: Native ARM64 support
  - QLever provides native ARM64 Docker images for optimal performance
  - No emulation required - runs natively on Apple Silicon

## Docker Implementation Details

The application uses Docker to run QLever in containers, addressing several key challenges:

### What Was Fixed for Docker Compatibility

1. **Direct Binary Execution**: Instead of using the `qlever` CLI orchestrator (which attempts Docker-in-Docker), we directly call `IndexBuilderMain` and `ServerMain` binaries inside the container.

2. **User Permission Mapping**: Uses Docker's `User` field (equivalent to `-u` flag) for proper file permissions across host and container.

3. **Smart Health Checks**: Implements exponential backoff retry mechanism to ensure the QLever server is fully ready before attempting queries.

4. **Settings Configuration**: Creates proper `settings.json` file required by IndexBuilderMain.

5. **Platform Detection**: Automatically detects ARM64 architecture for Apple Silicon compatibility.

## Quick Start

1. **Install dependencies**
   ```bash
   npm run install:all
   ```

2. **Start development server**
   ```bash
   npm run dev
   ```
   This will start both the backend (Express) and frontend (React) servers.

3. **Open the application**
   - Frontend: http://localhost:5173
   - Backend API: http://localhost:3000

## Production Build

```bash
npm run build
npm start
```

## Project Structure

```
qlever-manager/
├─ client/          # React frontend
├─ server/          # Express backend
├─ PLAN.md          # Detailed project plan
└─ README.md        # This file
```

## Usage

### Multi-Instance Workflow

1. **Ensure Docker is running** (Docker Desktop icon should be visible in menu bar)

2. **View Instances**: The home page displays all your QLever instances with their status

3. **Create New Instance**:
   - Click "+ New Instance"
   - Enter a unique name for your instance
   - Add RDF file paths (.nt or .ttl format)
   - Optionally specify a port (or let it auto-assign)
   - Click "Create Instance"
   - The system will build the index and start the server automatically

4. **Manage Instances**:
   - **Start**: Resume a stopped instance (reuses existing index - no rebuild!)
   - **Stop**: Pause an instance without losing data
   - **View**: Open the instance dashboard with stats and query console
   - **Delete**: Permanently remove an instance and its index files

5. **Instance Dashboard**:
   - Monitor real-time stats (CPU, RAM, uptime, triple count)
   - View endpoint URL and port
   - Control instance state (start/stop)

6. **Query Console**:
   - Write and execute SPARQL queries
   - View results in a formatted table
   - Access per-instance query history
   - Click history items to reload previous queries

### Key Benefits

- **Multiple Endpoints**: Run several SPARQL endpoints simultaneously on different ports
- **No Rebuild Required**: Stop and restart instances without rebuilding indexes (saves significant time!)
- **Isolated History**: Each instance maintains its own query history
- **Resource Monitoring**: Track CPU, memory, and uptime for each instance independently
- **Port Management**: Automatic port assignment prevents conflicts (starts from 7001)

**First Run**: The app will automatically pull the QLever Docker image (may take a few minutes).

### Example Use Cases

- **Multiple Datasets**: Run separate endpoints for different RDF datasets (e.g., one for CIDOC-CRM, another for Dublin Core)
- **Development & Production**: Keep a stable production endpoint while testing on another instance
- **Experimentation**: Try different queries or configurations without affecting your main endpoint
- **Resource Management**: Stop unused instances to free up resources, restart when needed

## Documentation

For detailed architecture, API specs, and implementation notes, see [PLAN.md](./PLAN.md).

## License

MIT
