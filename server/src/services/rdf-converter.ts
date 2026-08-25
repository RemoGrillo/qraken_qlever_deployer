import path from 'path';
import fs from 'fs';
import { RdfXmlParser } from 'rdfxml-streaming-parser';
import { Writer, DataFactory } from 'n3';

/**
 * Pure‑JS replacement for the previous rapper/raptor2 CLI integration.
 *
 * We use:
 *   - `rdfxml-streaming-parser` (streaming RDF/XML parser, pure JS)
 *   - `n3` (streaming N-Triples writer)
 *
 * The exported API is kept backwards compatible with the old rapper-based
 * implementation so callers (upload route, client) don't need to change.
 */

/**
 * Backwards‑compatible stub. With the pure‑JS converter, the tool is always
 * available (no external binary needed). Kept so the `/converter-status`
 * endpoint and the client's `converterAvailable` check keep working.
 */
export async function isRapperAvailable(): Promise<boolean> {
  return true;
}

/**
 * Build a stream pipeline that parses RDF/XML from `inputPath` and pipes
 * N‑Triples into the given writable. Resolves when done.
 *
 * Emits periodic progress lines so callers can see something is happening
 * on large files (% of bytes consumed + throughput MB/s).
 */
async function streamRdfXmlToNTriples(
  inputPath: string,
  writable: NodeJS.WritableStream
): Promise<{ tripleCount: number; parseErrors: number; elapsedMs: number }> {
  const baseIRI = `file://${path.resolve(inputPath)}`;
  const parser = new RdfXmlParser({ baseIRI });

  // n3 Writer in N-Triples mode. Using format: 'N-Triples' disables prefixes
  // and writes one triple per line, which is exactly what QLever wants.
  const writer = new Writer(writable as any, { format: 'N-Triples', end: false });

  let tripleCount = 0;
  let parseErrors = 0;
  let bytesRead = 0;

  const totalBytes = fs.statSync(inputPath).size;
  const started = Date.now();

  // Throttled progress logger: fire at most every 1s, and only for files
  // larger than ~5 MB (small files finish before the first tick anyway).
  const progressEvery = 1000; // ms
  let lastLog = started;
  const maybeLogProgress = () => {
    if (totalBytes < 5 * 1024 * 1024) return;
    const now = Date.now();
    if (now - lastLog < progressEvery) return;
    lastLog = now;
    const pct = totalBytes > 0 ? Math.min(100, (bytesRead / totalBytes) * 100) : 0;
    const elapsedS = (now - started) / 1000;
    const mbPerSec = elapsedS > 0 ? bytesRead / (1024 * 1024) / elapsedS : 0;
    const etaS =
      bytesRead > 0 && totalBytes > bytesRead
        ? ((totalBytes - bytesRead) / bytesRead) * elapsedS
        : 0;
    console.log(
      `   ⏱  ${path.basename(inputPath)}: ${pct.toFixed(1)}% · ` +
        `${tripleCount.toLocaleString()} triples · ` +
        `${mbPerSec.toFixed(1)} MB/s · ` +
        `eta ~${formatDuration(etaS)}`
    );
  };

  await new Promise<void>((resolve, reject) => {
    const input = fs.createReadStream(inputPath, {
      highWaterMark: 1024 * 1024, // 1 MiB chunks — good balance for GB-sized files
    });

    input.on('data', (chunk) => {
      bytesRead += chunk.length;
      maybeLogProgress();
    });

    input.on('error', reject);

    // Back-pressure handling: if the output WriteStream says it's full
    // (write() returns false), pause the RDF/XML parser (and therefore the
    // upstream file read) until the 'drain' event. Without this, on
    // multi-GB files the N3 Writer buffer grows unbounded and Node runs
    // out of heap.
    let paused = false;
    const out = writable as NodeJS.WritableStream & {
      writableNeedDrain?: boolean;
    };
    out.on('drain', () => {
      if (paused) {
        paused = false;
        (parser as any).resume?.();
      }
    });

    parser.on('data', (quad) => {
      try {
        // N-Triples has no named graphs — force default graph so the writer
        // won't try to emit them (shouldn't happen for RDF/XML anyway).
        const q = DataFactory.quad(
          quad.subject,
          quad.predicate,
          quad.object,
          DataFactory.defaultGraph()
        );
        writer.addQuad(q);
        tripleCount++;

        // The n3 Writer writes synchronously to the underlying stream,
        // so if the stream is saturated, `writableNeedDrain` flips to
        // true. Pause the parser until it drains.
        if ((writable as NodeJS.WritableStream & { writableNeedDrain?: boolean })
          .writableNeedDrain && !paused) {
          paused = true;
          (parser as any).pause?.();
        }
      } catch (err) {
        parseErrors++;
        console.warn(`   ⚠️  skipping malformed triple: ${(err as Error).message}`);
      }
    });

    parser.on('error', (err) => {
      parseErrors++;
      // Match the old rapper behavior: warn but keep whatever we've produced.
      console.warn(`   ⚠️  RDF/XML parse error in ${path.basename(inputPath)}: ${err.message}`);
      // Don't reject — let the stream finish if possible.
    });

    parser.on('end', () => {
      // Flush the N3 writer. In N-Triples mode with end:false the writer
      // doesn't close the underlying stream; calling end() just flushes
      // any buffered output.
      writer.end((err) => {
        if (err) return reject(err);
        resolve();
      });
    });

    input.pipe(parser as unknown as NodeJS.WritableStream);
  });

  return { tripleCount, parseErrors, elapsedMs: Date.now() - started };
}

/** Human-readable duration ("2m 14s", "45s", "1h 3m"). */
function formatDuration(seconds: number): string {
  if (!isFinite(seconds) || seconds < 0) return '?';
  if (seconds < 1) return '<1s';
  const s = Math.round(seconds);
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  const rs = s % 60;
  if (m < 60) return rs ? `${m}m ${rs}s` : `${m}m`;
  const h = Math.floor(m / 60);
  const rm = m % 60;
  return rm ? `${h}h ${rm}m` : `${h}h`;
}

/**
 * Convert a single RDF/XML file (.rdf) to N-Triples (.nt).
 * Returns the path to the converted .nt file.
 */
export async function convertRdfToNt(inputPath: string): Promise<string> {
  const dir = path.dirname(inputPath);
  const baseName = path.basename(inputPath, path.extname(inputPath));
  const outputPath = path.join(dir, `${baseName}.nt`);

  console.log(`🔄 Converting ${path.basename(inputPath)} → ${baseName}.nt ...`);

  const out = fs.createWriteStream(outputPath, { encoding: 'utf-8' });

  try {
    const { tripleCount, parseErrors } = await streamRdfXmlToNTriples(inputPath, out);

    await new Promise<void>((resolve, reject) => {
      out.end(() => resolve());
      out.on('error', reject);
    });

    const stats = fs.statSync(outputPath);
    console.log(
      `   ✅ Converted successfully (${tripleCount} triples, ` +
        `${(stats.size / (1024 * 1024)).toFixed(2)} MB)` +
        (parseErrors > 0 ? ` — ${parseErrors} warning(s)` : '')
    );

    return outputPath;
  } catch (error: any) {
    // Close the output stream if still open
    try {
      out.destroy();
    } catch {
      // ignore
    }

    if (fs.existsSync(outputPath) && fs.statSync(outputPath).size > 0) {
      console.warn(`   ⚠️ parser reported errors but produced output. Using partial result.`);
      return outputPath;
    }

    throw new Error(
      `Failed to convert ${path.basename(inputPath)}: ${error.message || error}`
    );
  }
}

/**
 * Convert a single RDF/XML file and append the N-Triples output to an
 * existing file. Used for merging multiple .rdf files into one .nt output.
 */
export async function convertRdfAndAppend(
  inputPath: string,
  outputPath: string
): Promise<void> {
  console.log(
    `🔄 Converting ${path.basename(inputPath)} → appending to ${path.basename(outputPath)} ...`
  );

  const out = fs.createWriteStream(outputPath, { flags: 'a', encoding: 'utf-8' });

  try {
    const { tripleCount, parseErrors } = await streamRdfXmlToNTriples(inputPath, out);

    await new Promise<void>((resolve, reject) => {
      out.end(() => resolve());
      out.on('error', reject);
    });

    console.log(
      `   ✅ Appended ${tripleCount} triple(s)` +
        (parseErrors > 0 ? ` (${parseErrors} warning(s))` : '')
    );
  } catch (error: any) {
    try {
      out.destroy();
    } catch {
      // ignore
    }
    // Don't throw — continue with other files (matches old rapper behavior).
    console.warn(
      `   ⚠️ parser error for ${path.basename(inputPath)}: ${error.message || error}`
    );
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
 *
 * @param rdfFilePaths - array of .rdf file paths to convert
 * @param outputDir    - directory where the merged file will be created
 * @param outputName   - name for the output file (without extension)
 * @returns path to the merged .nt file
 */
export async function convertAndMergeRdfFiles(
  rdfFilePaths: string[],
  outputDir: string,
  outputName: string
): Promise<{
  mergedPath: string;
  convertedCount: number;
  errorCount: number;
  errors: string[];
}> {
  const mergedPath = path.join(outputDir, `${outputName}.nt`);
  let convertedCount = 0;
  let errorCount = 0;
  const errors: string[] = [];

  // Create/clear the output file
  fs.writeFileSync(mergedPath, '', 'utf-8');

  console.log(
    `🔄 Converting and merging ${rdfFilePaths.length} RDF/XML file(s) → ${outputName}.nt ...`
  );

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
 * Cheap synchronous sniff: does this file look like RDF/XML?
 *
 * We read only the first chunk and look for an XML declaration or an
 * `<rdf:RDF>` / `<RDF` root element. Used to decide whether a `.owl` file
 * needs conversion, because an OWL ontology may be serialised as RDF/XML
 * (needs conversion) *or* as Turtle (QLever can index it directly, so
 * converting it with the RDF/XML parser would silently drop every triple).
 */
function looksLikeRdfXml(filePath: string): boolean {
  try {
    const fd = fs.openSync(filePath, 'r');
    try {
      const buf = Buffer.alloc(1024);
      const bytes = fs.readSync(fd, buf, 0, buf.length, 0);
      const head = buf.toString('utf-8', 0, bytes);
      return /^\s*(<\?xml|<!--|<rdf:RDF|<RDF[\s>])/i.test(head) || /<rdf:RDF[\s>]/i.test(head);
    } finally {
      fs.closeSync(fd);
    }
  } catch {
    // If we can't read it, fall back to treating it as RDF/XML (same as .rdf).
    return true;
  }
}

/**
 * Check which uploaded file paths hold RDF/XML data that needs converting
 * to N-Triples before QLever can index it.
 *
 * `.rdf` is RDF/XML by convention. `.owl` is content-sniffed: only the
 * RDF/XML ontologies are converted; Turtle-serialised `.owl` files pass
 * through and are indexed directly (as ttl).
 */
export function findRdfFiles(filePaths: string[]): string[] {
  return filePaths.filter((f) => {
    const ext = path.extname(f).toLowerCase();
    if (ext === '.rdf') return true;
    if (ext === '.owl') return looksLikeRdfXml(f);
    return false;
  });
}
