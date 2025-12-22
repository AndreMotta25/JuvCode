import fsAsync from "node:fs/promises";
import path from "node:path";
import { glob } from "glob";
import { VectorStore } from "../services/vectorStore";

// Interface simplificada para busca inteligente
export interface IntelligentSearchResult {
  path: string;
  relevanceScore: number;
  fileType: string;
  size: number;
  matchedKeywords: string[];
}

// Cache para resultados de busca
const searchCache = new Map<string, {
  results: IntelligentSearchResult[];
  timestamp: number;
}>();
const SEARCH_CACHE_TTL = 10 * 60 * 1000; // 10 minutos

/**
 * Busca de arquivos baseada SOMENTE em Embeddings (Vetorial)
 */
export async function intelligentFileSearch(
  appPath: string,
  query: string,
  appId?: number,
  maxResults = 10
): Promise<IntelligentSearchResult[]> {
  const cacheKey = `${appPath}:${query}:${maxResults}:${appId}`;
  const now = Date.now();
  
  // Verifica cache
  const cached = searchCache.get(cacheKey);
  if (cached && (now - cached.timestamp) < SEARCH_CACHE_TTL) {
    console.log(`Cache hit para busca vetorial: "${query}"`);
    return cached.results;
  }

  try {
    console.log(`Executando busca vetorial para: "${query}"`);
    
    if (!appId) {
        console.warn('AppId não fornecido para busca vetorial. Retornando vazio.');
        return [];
    }

    const vectorStore = VectorStore.getInstance();
    const hasIndex = await vectorStore.hasIndex(appId);
    
    // Se não tem índice, indexa agora (bloqueante na primeira vez)
    if (!hasIndex) {
        console.log('Criando índice vetorial pela primeira vez...');
        await vectorStore.indexApp(appId, appPath);
    } else {
        // Atualiza em background
        vectorStore.indexApp(appId, appPath).catch(err => console.error('Erro na indexação background:', err));
    }

    // Busca vetorial pura
    const vectorResults = await vectorStore.search(appId, query, maxResults);
    console.log(`Busca vetorial encontrou ${vectorResults.length} resultados`);

    // Hidrata os resultados lendo os arquivos
    const results: IntelligentSearchResult[] = [];
    
    for (const v of vectorResults) {
        try {
            const fullPath = path.join(appPath, v.path);
            const stats = await fsAsync.stat(fullPath);
            
            // Lê o conteúdo (limitado)
            const content = await fsAsync.readFile(fullPath, 'utf-8');
            
            results.push({
                path: v.path,
                relevanceScore: v.score * 100, // Escala 0-100
                fileType: getFileType(v.path),
                size: stats.size,
                matchedKeywords: ['semantic-match']
            });
        } catch (err) {
            console.warn(`Erro ao ler arquivo retornado pelo vetor: ${v.path}`, err);
        }
    }
    
    // Cache do resultado
    searchCache.set(cacheKey, {
      results,
      timestamp: now
    });
    
    return results;
    
  } catch (error) {
    console.error('Erro na busca vetorial:', error);
    return [];
  }
}

/**
 * Determina tipo de arquivo pela extensão
 */
function getFileType(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  const typeMap: Record<string, string> = {
    '.ts': 'typescript', '.tsx': 'typescript-react',
    '.js': 'javascript', '.jsx': 'javascript-react',
    '.py': 'python', '.java': 'java', '.cs': 'csharp',
    '.go': 'go', '.rs': 'rust', '.php': 'php', '.rb': 'ruby',
    '.kt': 'kotlin', '.swift': 'swift',
    '.css': 'css', '.scss': 'scss', '.less': 'less',
    '.html': 'html', '.vue': 'vue', '.svelte': 'svelte',
    '.json': 'json', '.yaml': 'yaml', '.yml': 'yaml', '.md': 'markdown',
  };
  return typeMap[ext] || 'unknown';
}

/**
 * Constrói contexto inteligente baseado em busca
 */
export async function buildIntelligentContext(
  appPath: string,
  query: string,
  appId?: number,
  maxFiles = 15
): Promise<{
  files: Array<{
    path: string;
    content: string;
    relevanceScore: number;
    matchedKeywords: string[];
  }>;
  searchMethod: 'intelligent' | 'fallback';
  totalFiles: number;
}> {
  try {
    // Busca vetorial
    const searchResults = await intelligentFileSearch(appPath, query, appId, maxFiles);
    
    // Se não encontrou nada na busca vetorial, tenta o fallback
    if (searchResults.length === 0) {
      console.log('Busca vetorial não retornou resultados, tentando fallback...');
      const fallbackResults = await fallbackGlobSearch(appPath, query, maxFiles);
      return {
        files: fallbackResults,
        searchMethod: 'fallback',
        totalFiles: fallbackResults.length
      };
    }

    // Constrói contexto com os arquivos encontrados
    const contextFiles = [];
    const includedPaths = new Set<string>();

    for (const result of searchResults) {
      if (includedPaths.has(result.path)) continue;

      try {
        const fullPath = path.join(appPath, result.path);
        const content = await fsAsync.readFile(fullPath, 'utf-8');
        
        contextFiles.push({
          path: result.path,
          content: content,
          relevanceScore: result.relevanceScore,
          matchedKeywords: result.matchedKeywords
        });
        includedPaths.add(result.path);

        // Tenta encontrar imports e incluir arquivos relacionados (Recursive Dependency Resolution)
        if (result.relevanceScore > 20) {
             const importMatches = content.match(/from\s+['"](\.[^'"]+)['"]/g) || [];
             for (const importStr of importMatches) { 
                try {
                    const importPath = importStr.match(/['"](\.[^'"]+)['"]/)?.[1];
                    if (importPath) {
                        const dir = path.dirname(fullPath);
                        let resolvedPath = path.resolve(dir, importPath);
                        
                        // Tenta adicionar extensões comuns
                        if (!path.extname(resolvedPath)) {
                            const extensions = ['.ts', '.tsx', '.js', '.jsx'];
                            for (const ext of extensions) {
                                if (await fsAsync.stat(resolvedPath + ext).catch(() => false)) {
                                    resolvedPath += ext;
                                    break;
                                }
                            }
                        }

                        const relPath = path.relative(appPath, resolvedPath);
                        if (!includedPaths.has(relPath) && !relPath.startsWith('..')) {
                             if (await fsAsync.stat(resolvedPath).catch(() => false)) {
                                 const importContent = await fsAsync.readFile(resolvedPath, 'utf-8');
                                 contextFiles.push({
                                    path: relPath,
                                    content: importContent,
                                    relevanceScore: result.relevanceScore * 0.5,
                                    matchedKeywords: ['dependency']
                                 });
                                 includedPaths.add(relPath);
                             }
                        }
                    }
                } catch (e) {}
            }
        }

      } catch (error) {
        console.warn(`Erro ao ler arquivo ${result.path}:`, error);
      }
    }

    return {
      files: contextFiles,
      searchMethod: 'intelligent',
      totalFiles: searchResults.length
    };

  } catch (error) {
    console.error('Erro ao construir contexto inteligente:', error);
    
    // Fallback final
    const fallbackResults = await fallbackGlobSearch(appPath, query, maxFiles);
    return {
      files: fallbackResults,
      searchMethod: 'fallback',
      totalFiles: fallbackResults.length
    };
  }
}

const STOP_WORDS = new Set([
  'the', 'a', 'an', 'and', 'or', 'but', 'in', 'on', 'at', 'to', 'for', 'of', 'with', 'by',
  'o', 'a', 'os', 'as', 'um', 'uma', 'e', 'ou', 'mas', 'em', 'no', 'na', 'de', 'da', 'do', 'com', 'por', 'para', 'que', 'se',
  'eu', 'voce', 'ele', 'ela', 'isso', 'aquilo', 'estou', 'esta', 'está', 'como', 'onde', 'quando', 'quem', 'qual',
  'mexer', 'alterar', 'mudar', 'criar', 'fazer', 'verificar', 'checar', 'analisar'
]);

/**
 * Extrai palavras-chave de uma query
 */
function extractKeywords(text: string): string[] {
  return text.toLowerCase()
    .replace(/[^\w\s]/g, ' ')
    .split(/\s+/)
    .filter(word => word.length > 2 && !STOP_WORDS.has(word))
    .slice(0, 10); // Máximo 10 palavras
}

/**
 * Fallback com busca por padrões glob
 */
async function fallbackGlobSearch(
  appPath: string,
  query: string,
  maxFiles: number
): Promise<Array<{
  path: string;
  content: string;
  relevanceScore: number;
  matchedKeywords: string[];
}>> {
  const keywords = extractKeywords(query);
  if (keywords.length === 0) return [];

  const results: Array<{
    path: string;
    content: string;
    relevanceScore: number;
    matchedKeywords: string[];
  }> = [];

  try {
    const patterns = [
      `**/*${keywords[0]}*`,
      `**/*.{ts,tsx,js,jsx,py,java,cs}`
    ];

    for (const pattern of patterns) {
      const matches = await glob(pattern, {
        cwd: appPath,
        nodir: true,
        ignore: [
          '**/node_modules/**',
          '**/.git/**',
          '**/dist/**',
          '**/build/**'
        ]
      });

      for (const match of matches.slice(0, 20)) {
        try {
          const filePath = path.join(appPath, match);
          const content = await fsAsync.readFile(filePath, 'utf-8');
          const relativePath = path.relative(appPath, filePath);
          
          let score = 0;
          const matchedKeywords: string[] = [];
          
          keywords.forEach(keyword => {
            if (match.toLowerCase().includes(keyword)) {
              score += 10;
              matchedKeywords.push(keyword);
            }
          });

          if (score > 0) {
            results.push({
              path: relativePath,
              content: content,
              relevanceScore: score,
              matchedKeywords
            });
          }
        } catch (error) {}
      }
    }
  } catch (error) {
    console.error('Erro no fallback glob search:', error);
  }

  const uniqueResults = results.filter((result, index, self) => 
    index === self.findIndex(r => r.path === result.path)
  );

  return uniqueResults
    .sort((a, b) => b.relevanceScore - a.relevanceScore)
    .slice(0, maxFiles);
}

export function clearSearchCache(): void {
  searchCache.clear();
  console.log('Cache de busca inteligente limpo');
}

export function getSearchCacheStats(): { entries: number; totalSize: number } {
  return {
    entries: searchCache.size,
    totalSize: searchCache.size
  };
}
