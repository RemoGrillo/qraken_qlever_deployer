import { Router } from 'express';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import {
  isRapperAvailable,
  convertRdfFiles,
  convertAndMergeRdfFiles,
  findRdfFiles,
} from '../services/rdf-converter';

const router = Router();

// Create uploads directory if it doesn't exist
const uploadsDir = path.join(__dirname, '../../data/uploads');
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}

// Configure multer for file uploads
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, uploadsDir);
  },
  filename: (req, file, cb) => {
    // Keep original filename with timestamp prefix to avoid conflicts
    const timestamp = Date.now();
    cb(null, `${timestamp}_${file.originalname}`);
  },
});

const upload = multer({
  storage,
  fileFilter: (req, file, cb) => {
    // Accept .nt, .ttl, .nq, and .rdf (RDF/XML) files
    const ext = path.extname(file.originalname).toLowerCase();
    if (ext === '.nt' || ext === '.ttl' || ext === '.nq' || ext === '.rdf') {
      cb(null, true);
    } else {
      cb(new Error('Only .nt, .ttl, .nq, and .rdf files are allowed'));
    }
  },
});

/**
 * POST /api/upload - Upload RDF files
 * Now also accepts .rdf (RDF/XML) files.
 * Returns { filePaths, rdfFiles } where rdfFiles lists any .rdf files that need conversion.
 */
router.post('/', upload.array('files'), (req, res) => {
  try {
    if (!req.files || !Array.isArray(req.files) || req.files.length === 0) {
      return res.status(400).json({ error: 'No files uploaded' });
    }

    const filePaths = req.files.map((file) => file.path);
    const rdfFiles = findRdfFiles(filePaths);

    res.json({
      filePaths,
      rdfFiles,
      totalFiles: filePaths.length,
      rdfCount: rdfFiles.length,
    });
  } catch (error) {
    console.error('Error uploading files:', error);
    res.status(500).json({
      error: error instanceof Error ? error.message : 'Upload failed',
    });
  }
});

/**
 * GET /api/upload/converter-status - Check if rapper is available for RDF/XML conversion
 */
router.get('/converter-status', async (req, res) => {
  try {
    const available = await isRapperAvailable();
    res.json({ available });
  } catch (error) {
    res.json({ available: false });
  }
});

/**
 * POST /api/upload/convert - Convert .rdf files to .nt (N-Triples)
 * Body: {
 *   filePaths: string[]   - array of all uploaded file paths
 *   outputName?: string   - if provided, all .rdf files are merged into a single {outputName}.nt
 * }
 * Returns the final file paths (replacing the .rdf paths with .nt paths)
 */
router.post('/convert', async (req, res) => {
  try {
    const { filePaths, outputName } = req.body as {
      filePaths: string[];
      outputName?: string;
    };

    if (!filePaths || filePaths.length === 0) {
      return res.status(400).json({ error: 'No file paths provided' });
    }

    // Verify rapper is available
    const rapperAvailable = await isRapperAvailable();
    if (!rapperAvailable) {
      return res.status(503).json({
        error:
          'The rapper tool (raptor2) is not installed. Install it with: brew install raptor',
      });
    }

    // Only convert .rdf files
    const rdfFiles = findRdfFiles(filePaths);
    if (rdfFiles.length === 0) {
      return res.json({ convertedPaths: filePaths, conversions: [] });
    }

    console.log(`🔄 Converting ${rdfFiles.length} RDF/XML file(s) to N-Triples...`);

    // Non-.rdf files pass through as-is
    const nonRdfPaths = filePaths.filter(
      (fp) => path.extname(fp).toLowerCase() !== '.rdf'
    );

    // If outputName is provided, merge all .rdf files into a single .nt
    if (outputName) {
      const safeName = outputName.replace(/[^a-zA-Z0-9_-]/g, '_');
      const result = await convertAndMergeRdfFiles(rdfFiles, uploadsDir, safeName);

      if (result.errorCount > 0 && result.convertedCount === 0) {
        return res.status(500).json({
          error: `All conversions failed:\n${result.errors.join('\n')}`,
        });
      }

      // Final paths: non-rdf files + the single merged .nt file
      const convertedPaths = [...nonRdfPaths, result.mergedPath];

      console.log(`✅ Merged ${result.convertedCount} file(s) into ${safeName}.nt`);

      return res.json({
        convertedPaths,
        merged: true,
        mergedPath: result.mergedPath,
        convertedCount: result.convertedCount,
        errorCount: result.errorCount,
        errors: result.errors,
      });
    }

    // Otherwise, convert each .rdf file individually
    const results = await convertRdfFiles(rdfFiles);

    // Check for errors
    const errors = results.filter((r) => r.error);
    if (errors.length > 0) {
      const errorMessages = errors.map(
        (e) => `${path.basename(e.original)}: ${e.error}`
      );
      return res.status(500).json({
        error: `Conversion failed for ${errors.length} file(s):\n${errorMessages.join('\n')}`,
        conversions: results,
      });
    }

    // Build the final file paths: replace .rdf paths with converted .nt paths
    const convertedPaths = filePaths.map((fp) => {
      const conversion = results.find((r) => r.original === fp);
      return conversion ? conversion.converted : fp;
    });

    console.log(`✅ All ${rdfFiles.length} file(s) converted successfully`);

    res.json({ convertedPaths, conversions: results, merged: false });
  } catch (error) {
    console.error('Error converting RDF files:', error);
    res.status(500).json({
      error: error instanceof Error ? error.message : 'Conversion failed',
    });
  }
});

export default router;
