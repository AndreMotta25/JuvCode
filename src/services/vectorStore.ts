import { pipeline, env } from '@xenova/transformers';
import { db } from '../db';
import { fileEmbeddings } from '../db/schema';
import { eq, and } from 'drizzle-orm';
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { glob } from 'glob';
import log from 'electron-log';
import { getUserDataPath } from '../paths/paths';

// Configure transformers
env.allowLocalModels = false;
env.allowRemoteModels = true;
env.cacheDir = path.join(getUserDataPath(), 'models');

const logger = log.scope('vector-store');

export interface SearchResult {
  path: string;
  score: number;
}

export class VectorStore {
  private static instance: VectorStore;
  private extractor: any = null;
  private isInitializing = false;

  private constructor() {}

  static getInstance() {
    if (!VectorStore.instance) {
      VectorStore.instance = new VectorStore();
    }
    return VectorStore.instance;
  }

  async init() {
    if (this.extractor) return;
    if (this.isInitializing) {
        // Wait for initialization
        while (this.isInitializing) {
            await new Promise(r => setTimeout(r, 100));
        }
        return;
    }

    try {
      this.isInitializing = true;
      logger.log('Initializing embedding model (Xenova/all-MiniLM-L6-v2)...');
      // Use quantization for smaller model (~23MB)
      this.extractor = await pipeline('feature-extraction', 'Xenova/all-MiniLM-L6-v2');
      logger.log('Embedding model initialized successfully');
    } catch (error) {
      logger.error('Failed to initialize embedding model:', error);
      throw error;
    } finally {
        this.isInitializing = false;
    }
  }

  async getEmbedding(text: string): Promise<number[]> {
    await this.init();
    if (!this.extractor) throw new Error('Model not initialized');
    
    // Chunking logic to handle large files
    // 512 characters per chunk with 100 overlap
    const CHUNK_SIZE = 512;
    const OVERLAP = 100;
    
    if (text.length <= CHUNK_SIZE) {
        const output = await this.extractor(text, { pooling: 'mean', normalize: true });
        return Array.from(output.data);
    }

    const chunks: string[] = [];
    for (let i = 0; i < text.length; i += (CHUNK_SIZE - OVERLAP)) {
        chunks.push(text.slice(i, i + CHUNK_SIZE));
        // Limit to reasonable number of chunks to prevent freezing
        if (chunks.length >= 30) break; // ~15k chars coverage
    }

    // Embed all chunks
    const embeddings = await Promise.all(chunks.map(chunk => 
        this.extractor(chunk, { pooling: 'mean', normalize: true })
    ));

    // Mean pooling of chunk embeddings
    const numChunks = embeddings.length;
    const vectorSize = embeddings[0].data.length;
    const combinedEmbedding = new Array(vectorSize).fill(0);

    for (const emb of embeddings) {
        for (let i = 0; i < vectorSize; i++) {
            combinedEmbedding[i] += emb.data[i];
        }
    }

    // Average
    for (let i = 0; i < vectorSize; i++) {
        combinedEmbedding[i] /= numChunks;
    }

    // Normalize final vector (L2 norm)
    let norm = 0;
    for (let i = 0; i < vectorSize; i++) {
        norm += combinedEmbedding[i] * combinedEmbedding[i];
    }
    norm = Math.sqrt(norm);
    
    if (norm > 0) {
        for (let i = 0; i < vectorSize; i++) {
            combinedEmbedding[i] /= norm;
        }
    }

    return combinedEmbedding;
  }

  private calculateHash(content: string): string {
    return crypto.createHash('sha256').update(content).digest('hex');
  }

  /**
   * Index all files in the app
   */
  async indexApp(appId: number, appPath: string) {
    logger.log(`Starting indexing for app ${appId} at ${appPath}`);
    await this.init();

    // Find relevant files (same logic as intelligentContext)
    const files = await glob(`**/*.{ts,tsx,js,jsx,py,java,cs,go,rs,php,rb,kt,swift,css,html,md,json}`, {
        cwd: appPath,
        nodir: true,
        ignore: [
            '**/node_modules/**',
            '**/.git/**',
            '**/dist/**',
            '**/build/**',
            '**/.next/**',
            'package-lock.json'
        ]
    });

    logger.log(`Found ${files.length} files to scan`);
    let processed = 0;
    let skipped = 0;

    // Process in batches
    const BATCH_SIZE = 10;
    for (let i = 0; i < files.length; i += BATCH_SIZE) {
        const batch = files.slice(i, i + BATCH_SIZE);
        await Promise.all(batch.map(async (filePath) => {
            try {
                const fullPath = path.join(appPath, filePath);
                // Skip large files
                const stats = await fs.stat(fullPath);
                if (stats.size > 100 * 1024) return; // Skip > 100KB for embeddings

                const content = await fs.readFile(fullPath, 'utf-8');
                const hash = this.calculateHash(content);

                // Check if exists and hash matches
                const existing = await db.query.fileEmbeddings.findFirst({
                    where: and(
                        eq(fileEmbeddings.appId, appId),
                        eq(fileEmbeddings.filePath, filePath)
                    )
                });

                if (existing && existing.fileHash === hash) {
                    skipped++;
                    return;
                }

                // Generate embedding
                const embedding = await this.getEmbedding(content);

                // Upsert (Delete + Insert since SQLite upsert is tricky with Drizzle sometimes, but Drizzle supports it. 
                // Simple approach: Delete existing if any, then insert)
                if (existing) {
                    await db.delete(fileEmbeddings)
                        .where(eq(fileEmbeddings.id, existing.id));
                }

                await db.insert(fileEmbeddings).values({
                    appId,
                    filePath,
                    fileHash: hash,
                    embedding: embedding
                });
                
                processed++;
            } catch (err) {
                logger.warn(`Failed to index file ${filePath}:`, err);
            }
        }));
    }

    logger.log(`Indexing complete. Processed: ${processed}, Skipped (Unchanged): ${skipped}`);
    return { processed, skipped };
  }

  async hasIndex(appId: number): Promise<boolean> {
    const count = await db.query.fileEmbeddings.findFirst({
        where: eq(fileEmbeddings.appId, appId),
        columns: { id: true }
    });
    return !!count;
  }

  /**
   * Clear embeddings for an app
   */
  async clearAppEmbeddings(appId: number) {
    await db.delete(fileEmbeddings).where(eq(fileEmbeddings.appId, appId));
    logger.log(`Cleared embeddings for app ${appId}`);
  }

  /**
   * Search for similar files using Cosine Similarity
   */
  async search(appId: number, query: string, limit = 10): Promise<SearchResult[]> {
    await this.init();
    
    const queryEmbedding = await this.getEmbedding(query);

    // Fetch all embeddings for this app
    // Note: For large datasets, we should use a vector DB extension or optimized query.
    // Since this is local and likely < 10k files, in-memory comparison is acceptable.
    const allDocs = await db.query.fileEmbeddings.findMany({
        where: eq(fileEmbeddings.appId, appId),
        columns: {
            filePath: true,
            embedding: true
        }
    });

    if (allDocs.length === 0) return [];

    // Calculate cosine similarity
    const results = allDocs.map(doc => {
        const similarity = this.cosineSimilarity(queryEmbedding, doc.embedding);
        return {
            path: doc.filePath,
            score: similarity
        };
    });

    // Sort and slice
    return results
        .sort((a, b) => b.score - a.score)
        .slice(0, limit);
  }

  private cosineSimilarity(a: number[], b: number[]): number {
    let dotProduct = 0;
    let normA = 0;
    let normB = 0;
    for (let i = 0; i < a.length; i++) {
        dotProduct += a[i] * b[i];
        normA += a[i] * a[i];
        normB += b[i] * b[i];
    }
    return dotProduct / (Math.sqrt(normA) * Math.sqrt(normB));
  }
}
