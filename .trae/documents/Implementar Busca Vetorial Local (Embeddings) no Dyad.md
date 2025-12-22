# Implementar Busca Vetorial com Controle de UI

## 1. Backend: Core de Embeddings (Local & Por App)
*   **Modelo:** `Xenova/all-MiniLM-L6-v2` (Local, Grátis).
*   **Banco:** Tabela `file_embeddings` no SQLite, vinculada ao `appId`.
*   **Lógica:** Indexação incremental (só processa arquivos modificados).

## 2. Funcionalidades de Gerenciamento
Implementaremos funções para controle total do índice:
*   `indexApp(appId)`: Indexa/Atualiza o app atual.
*   `clearAppEmbeddings(appId)`: **Reseta/Apaga** o índice do app atual (solicitado).

## 3. Integração com a UI (Frontend)
Adicionaremos um controle visual para o usuário:
*   **Onde:** No cabeçalho do Chat ou menu de opções.
*   **Botão:** "♻️ Resetar Índice Inteligente" (ou similar).
*   **Ação:** Chama o backend para limpar os vetores e força uma reindexação limpa na próxima busca.

## 4. Passos de Execução
1.  **Dependências:** Instalar `@xenova/transformers`.
2.  **Schema:** Atualizar `src/db/schema.ts` com `file_embeddings`.
3.  **Backend:** Criar `src/services/vectorStore.ts` e IPC Handlers (`chat:reset-embeddings`).
4.  **Frontend:** Adicionar o botão de reset no componente de Chat.
5.  **Busca:** Atualizar `intelligentContext.ts` para usar a busca híbrida.
