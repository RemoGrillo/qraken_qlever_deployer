import fs from 'fs';
import path from 'path';
import { randomUUID } from 'crypto';
import { Instance } from '../types';

const INSTANCES_FILE = path.join(__dirname, '../../data/instances.json');

class InstanceRegistry {
  private instances: Map<string, Instance> = new Map();

  constructor() {
    this.loadFromDisk();
  }

  /**
   * Load instances from disk on startup
   */
  private loadFromDisk(): void {
    try {
      if (fs.existsSync(INSTANCES_FILE)) {
        const data = fs.readFileSync(INSTANCES_FILE, 'utf8');
        const instancesArray: Instance[] = JSON.parse(data);
        
        instancesArray.forEach(instance => {
          this.instances.set(instance.id, instance);
        });
        
        console.log(`✅ Loaded ${instancesArray.length} instance(s) from disk`);
      }
    } catch (error) {
      console.error('❌ Failed to load instances from disk:', error);
    }
  }

  /**
   * Save instances to disk
   */
  private saveToDisk(): void {
    try {
      const dir = path.dirname(INSTANCES_FILE);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }

      const instancesArray = Array.from(this.instances.values());
      fs.writeFileSync(INSTANCES_FILE, JSON.stringify(instancesArray, null, 2));
    } catch (error) {
      console.error('❌ Failed to save instances to disk:', error);
    }
  }

  /**
   * Create a new instance
   */
  create(name: string, port: number, datasetPath: string): Instance {
    const instance: Instance = {
      id: randomUUID(),
      name,
      status: 'stopped',
      containerId: null,
      port,
      datasetPath,
      createdAt: Date.now(),
    };

    this.instances.set(instance.id, instance);
    this.saveToDisk();
    
    console.log(`✅ Created instance: ${instance.name} (ID: ${instance.id})`);
    return instance;
  }

  /**
   * Get instance by ID
   */
  get(id: string): Instance | undefined {
    return this.instances.get(id);
  }

  /**
   * List all instances
   */
  list(): Instance[] {
    return Array.from(this.instances.values());
  }

  /**
   * Update an instance
   */
  update(id: string, updates: Partial<Instance>): Instance | undefined {
    const instance = this.instances.get(id);
    if (!instance) {
      return undefined;
    }

    const updatedInstance = { ...instance, ...updates };
    this.instances.set(id, updatedInstance);
    this.saveToDisk();

    return updatedInstance;
  }

  /**
   * Delete an instance
   */
  delete(id: string): boolean {
    const result = this.instances.delete(id);
    if (result) {
      this.saveToDisk();
      console.log(`✅ Deleted instance: ${id}`);
    }
    return result;
  }

  /**
   * Find next available port
   */
  findAvailablePort(startPort: number = 7001): number {
    const usedPorts = new Set(
      Array.from(this.instances.values()).map(i => i.port)
    );

    let port = startPort;
    while (usedPorts.has(port)) {
      port++;
    }

    return port;
  }

  /**
   * Check if port is available
   */
  isPortAvailable(port: number, excludeInstanceId?: string): boolean {
    for (const instance of this.instances.values()) {
      if (instance.port === port && instance.id !== excludeInstanceId) {
        return false;
      }
    }
    return true;
  }

  /**
   * Check if name is unique
   */
  isNameUnique(name: string, excludeInstanceId?: string): boolean {
    for (const instance of this.instances.values()) {
      if (instance.name === name && instance.id !== excludeInstanceId) {
        return false;
      }
    }
    return true;
  }
}

// Singleton instance
export const instanceRegistry = new InstanceRegistry();
