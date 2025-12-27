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
 * Constrói contexto inteligente combinado (Vetorial + Keywords)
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
  searchMethod: 'intelligent' | 'hybrid' | 'fallback';
  totalFiles: number;
}> {
  try {
    // 1. Busca Vetorial (Semântica)
    const vectorResultsPromise = intelligentFileSearch(appPath, query, appId, maxFiles);
    
    // 2. Busca por Palavras-chave (Lexical - Nome e Conteúdo)
    const keywordResultsPromise = keywordContentSearch(appPath, query, maxFiles);

    const [vectorResults, keywordResults] = await Promise.all([
      vectorResultsPromise,
      keywordResultsPromise
    ]);
    
    console.log(`Busca Híbrida: ${vectorResults.length} vetoriais, ${keywordResults.length} por keywords`);

    // 3. Combinar e Dedup
    const combinedMap = new Map<string, {
      path: string;
      content: string;
      relevanceScore: number;
      matchedKeywords: string[];
    }>();

    // Adiciona resultados vetoriais (peso base alto se for bom match)
    for (const res of vectorResults) {
        try {
            const fullPath = path.join(appPath, res.path);
            const content = await fsAsync.readFile(fullPath, 'utf-8');
            combinedMap.set(res.path, {
                path: res.path,
                content,
                relevanceScore: res.relevanceScore, // Score do vetor (0-100)
                matchedKeywords: res.matchedKeywords
            });
        } catch(e) {}
    }

    // Adiciona/Mescla resultados de keyword
    for (const res of keywordResults) {
        if (combinedMap.has(res.path)) {
            // Se já existe, aumenta o score (reforço)
            const existing = combinedMap.get(res.path)!;
            existing.relevanceScore += res.relevanceScore * 0.5; // Boost se aparecer nos dois
            existing.matchedKeywords = [...new Set([...existing.matchedKeywords, ...res.matchedKeywords])];
        } else {
            combinedMap.set(res.path, res);
        }
    }

    // Ordenar por score final
    let finalResults = Array.from(combinedMap.values())
        .sort((a, b) => b.relevanceScore - a.relevanceScore)
        .slice(0, maxFiles);

    // Se ainda não tiver nada, tenta o fallback antigo (glob simples)
    if (finalResults.length === 0) {
      console.log('Busca híbrida falhou, tentando fallback simples...');
      const fallbackResults = await fallbackGlobSearch(appPath, query, maxFiles);
      return {
        files: fallbackResults,
        searchMethod: 'fallback',
        totalFiles: fallbackResults.length
      };
    }

    // Expansão de Dependências (Imports)
    const includedPaths = new Set(finalResults.map(r => r.path));
    const expandedResults = [...finalResults];

    for (const result of finalResults) {
        // Só expande se tiver score razoável
        if (result.relevanceScore > 30) {
             const importMatches = result.content.match(/from\s+['"](\.[^'"]+)['"]/g) || [];
             for (const importStr of importMatches) { 
                try {
                    const importPath = importStr.match(/['"](\.[^'"]+)['"]/)?.[1];
                    if (importPath) {
                        const fullPath = path.join(appPath, result.path);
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
                                 // Adiciona como dependência com score menor
                                 expandedResults.push({
                                    path: relPath,
                                    content: importContent,
                                    relevanceScore: result.relevanceScore * 0.4, // 40% do score do pai
                                    matchedKeywords: ['dependency']
                                 });
                                 includedPaths.add(relPath);
                             }
                        }
                    }
                } catch (e) {}
            }
        }
    }

    return {
      files: expandedResults.slice(0, maxFiles + 5), // Permite um pouco mais se tiver deps
      searchMethod: 'hybrid',
      totalFiles: expandedResults.length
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
  'mexer', 'alterar', 'mudar', 'criar', 'fazer', 'verificar', 'checar', 'analisar', 'implementar', 'adicionar', 'remover',
  'function', 'const', 'var', 'let', 'return', 'import', 'export', 'class', 'interface', 'type', 'async', 'await'
]);

/**
 * Extrai palavras-chave de uma query
 */
function extractKeywords(text: string): string[] {
  return text.toLowerCase()
    .replace(/[^\w\s]/g, ' ')
    .split(/\s+/)
    .filter(word => word.length > 2 && !STOP_WORDS.has(word))
    // Prioriza palavras maiores ou que pareçam identificadores
    .sort((a, b) => b.length - a.length) 
    .slice(0, 8); // Máximo 8 palavras
}

/**
 * Busca por palavras-chave no NOME e no CONTEÚDO
 */
async function keywordContentSearch(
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

  console.log(`Keywords extraídas: ${keywords.join(', ')}`);

  const results: Array<{
    path: string;
    content: string;
    relevanceScore: number;
    matchedKeywords: string[];
  }> = [];

  try {
    // 1. Busca por glob (focada em nomes de arquivos)
    // Busca arquivos que contenham QUALQUER keyword no nome
    const globPromises = keywords.map(kw => glob(`**/*${kw}*`, {
        cwd: appPath,
        nodir: true,
        ignore: ['**/node_modules/**', '**/.git/**', '**/dist/**', '**/build/**', '**/*.json', '**/*.lock']
    }));

    const globResultsArrays = await Promise.all(globPromises);
    const globMatches = new Set(globResultsArrays.flat());

    // 2. Leitura e busca por conteúdo
    // Para otimizar, limitamos a busca de conteúdo a um conjunto de arquivos relevantes (ex: src/**)
    // Se globMatches for muito pequeno, expandimos a busca de conteúdo
    let filesToScan: string[] = Array.from(globMatches);
    
    // Se tivermos poucos matches por nome, adicionamos todos os arquivos fonte para scan de conteúdo
    if (filesToScan.length < 20) {
        const allSourceFiles = await glob('src/**/*.{ts,tsx,js,jsx,py,java,go,rs}', {
            cwd: appPath,
            nodir: true,
            ignore: ['**/node_modules/**', '**/*.test.*', '**/*.spec.*']
        });
        filesToScan = [...new Set([...filesToScan, ...allSourceFiles])];
    }

    // Limita para não matar a performance
    filesToScan = filesToScan.slice(0, 200);

    await Promise.all(filesToScan.map(async (relPath) => {
        try {
            const filePath = path.join(appPath, relPath);
            const content = await fsAsync.readFile(filePath, 'utf-8');
            const lowerContent = content.toLowerCase();
            const lowerPath = relPath.toLowerCase();
            
            let score = 0;
            const matchedKeywords: string[] = [];
            
            keywords.forEach(keyword => {
                let keywordScore = 0;
                
                // Match no nome do arquivo (Peso Alto)
                if (lowerPath.includes(keyword)) {
                    keywordScore += 30; // Peso alto para nome
                    // Bonus para match exato ou início
                    if (lowerPath.endsWith(`/${keyword}.ts`) || lowerPath.endsWith(`/${keyword}.tsx`)) keywordScore += 20;
                }
                
                // Match no conteúdo (Peso Médio)
                // Conta ocorrências simples (até um limite)
                const occurrences = lowerContent.split(keyword).length - 1;
                if (occurrences > 0) {
                    keywordScore += Math.min(occurrences * 2, 20); // Max 20 pts por conteúdo
                }

                if (keywordScore > 0) {
                    score += keywordScore;
                    matchedKeywords.push(keyword);
                }
            });

            if (score > 10) { // Threshold mínimo
                results.push({
                    path: relPath,
                    content: content,
                    relevanceScore: score,
                    matchedKeywords
                });
            }
        } catch (error) {}
    }));

  } catch (error) {
    console.error('Erro na busca por keywords:', error);
  }

  return results
    .sort((a, b) => b.relevanceScore - a.relevanceScore)
    .slice(0, maxFiles);
}

/**
 * Fallback com busca por padrões glob (usado apenas se vector falhar)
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
    return keywordContentSearch(appPath, query, maxFiles);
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
