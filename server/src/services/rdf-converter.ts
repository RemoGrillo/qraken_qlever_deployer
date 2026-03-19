import { exec } from 'child_process';
import path from 'path';
import fs from 'fs';
import { promisify } from 'util';

const execAsync = promisify(exec);

/**
 * Check if the `rapper` CLI tool (from raptor2) is available on the system.
 */
export async function isRapperAvailable(): Promise<boolean> {
  try {
    await execAsync('rapper --version');
    return true;
  } catch {
    return false;
  }
}

/**
 * Convert a single RDF/XML file (.rdf) to N-Triples (.nt) using `rapper`.
 * Returns the path to the converted .nt file.
 */
export async function convertRdfToNt(inputPath: string): Promise<string> {
  const dir = path.dirname(inputPath);
  const baseName = path.basename(inputPath, path.extname(inputPath));
  const outputPath = path.join(dir, `${baseName}.nt`);

  console.log(`🔄 Converting ${path.basename(inputPath)} → ${baseName}.nt ...`);

  try {
    const { stdout, stderr } = await execAsync(
      `rapper -i rdfxml -o ntriples "${inputPath}"`,
      { maxBuffer: 500 * 1024 * 1024 } // 500 MB buffer for large files
    );

    // rapper outputs triples to stdout
    fs.writeFileSync(outputPath, stdout, 'utf-8');

    if (stderr) {
      console.log(`   ℹ️  rapper: ${stderr.trim()}`);
    }

    const stats = fs.statSync(outputPath);
    console.log(`   ✅ Converted successfully (${(stats.size / (1024 * 1024)).toFixed(2)} MB)`);

    return outputPath;
  } catch (error: any) {
    if (fs.existsSync(outputPath) && fs.statSync(outputPath).size > 0) {
      console.warn(`   ⚠️ rapper reported errors but produced output. Using partial result.`);
      return outputPath;
    }

    throw new Error(
      `Failed to convert ${path.basename(inputPath)}: ${error.message || error}`
    );
  }
}

/**
 * Convert a single RDF/XML file and append the output to an existing file.
 * Used for merging multiple .rdf files into one .nt output.
 */
export async function convertRdfAndAppend(inputPath: string, outputPath: string): Promise<void> {
  console.log(`🔄 Converting ${path.basename(inputPath)} → appending to ${path.basename(outputPath)} ...`);

  try {
    const { stdout, stderr } = await execAsync(
      `rapper -i rdfxml -o ntriples "${inputPath}"`,
      { maxBuffer: 500 * 1024 * 1024 }
    );

    // Append to the merged output file
    fs.appendFileSync(outputPath, stdout, 'utf-8');

    if (stderr) {
      console.log(`   ℹ️  rapper: ${stderr.trim()}`);
    }

    console.log(`   ✅ Appended successfully`);
  } catch (error: any) {
    // rapper may still produce partial output on stderr exit
    console.warn(`   ⚠️ rapper error for ${path.basename(inputPath)}: ${error.message || error}`);
    // Don't throw — continue with other files
  }
}

/**
 * Convert multiple RDF/XML files to N-Triples.
 * Returns an array of { original, converted } objects.
 */
export async function convertRdfFiles(
  filePaths: string[]
): Promise<{ original: string; converted: string; error?: string }[]> {
  const results: { original: string; converted: string; error?: string }[] = [];

  for (const filePath of filePaths) {
    try {
      const converted = await convertRdfToNt(filePath);
      results.push({ original: filePath, converted });
    } catch (error: any) {
      results.push({
        original: filePath,
        converted: '',
        error: error.message || String(error),
      });
    }
  }

  return results;
}

/**
 * Convert multiple RDF/XML files and merge them all into a single .nt file.
 * @param rdfFilePaths - array of .rdf file paths to convert
 * @param outputDir - directory where the merged file will be created
 * @param outputName - name for the output file (without extension)
 * @returns path to the merged .nt file
 */
export async function convertAndMergeRdfFiles(
  rdfFilePaths: string[],
  outputDir: string,
  outputName: string
): Promise<{ mergedPath: string; convertedCount: number; errorCount: number; errors: string[] }> {
  const mergedPath = path.join(outputDir, `${outputName}.nt`);
  let convertedCount = 0;
  let errorCount = 0;
  const errors: string[] = [];

  // Create/clear the output file
  fs.writeFileSync(mergedPath, '', 'utf-8');

  console.log(`🔄 Converting and merging ${rdfFilePaths.length} RDF/XML file(s) → ${outputName}.nt ...`);

  for (const rdfPath of rdfFilePaths) {
    try {
      await convertRdfAndAppend(rdfPath, mergedPath);
      convertedCount++;
    } catch (error: any) {
      errorCount++;
      errors.push(`${path.basename(rdfPath)}: ${error.message || error}`);
    }
  }

  const stats = fs.statSync(mergedPath);
  console.log(
    `✅ Merged ${convertedCount}/${rdfFilePaths.length} file(s) into ${outputName}.nt ` +
    `(${(stats.size / (1024 * 1024)).toFixed(2)} MB)` +
    (errorCount > 0 ? ` — ${errorCount} error(s)` : '')
  );

  return { mergedPath, convertedCount, errorCount, errors };
}

/**
 * Check which uploaded file paths are .rdf files.
 */
export function findRdfFiles(filePaths: string[]): string[] {
  return filePaths.filter(
    (f) => path.extname(f).toLowerCase() === '.rdf'
  );
}
