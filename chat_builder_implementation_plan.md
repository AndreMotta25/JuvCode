# Plano de Implementação do Modo "Chat Builder"

## Objetivo
Criar o modo "chat builder" com literalmente todas as habilidades do modo "chat build", sendo idêntico em funcionalidade, apenas com um nome diferente.

## Análise do Modo "Build" Existente

### Habilidades Identificadas do Modo "Build":

1. **Geração e Edição de Código**
   - Usa tags `<dyad-write>` para criar/modificar arquivos
   - Usa tags `<dyad-rename>` para renomear arquivos
   - Usa tags `<dyad-delete>` para excluir arquivos
   - Usa tags `<dyad-add-dependency>` para instalar pacotes

2. **Comandos de Aplicação**
   - `<dyad-command type="rebuild">` - Reconstrói o app do zero
   - `<dyad-command type="restart">` - Reinicia o servidor
   - `<dyad-command type="refresh">` - Atualiza o preview
   - `<dyad-command type="run-script">` - Executa scripts do package.json

3. **Funcionalidades Especiais**
   - Suporte a Turbo Edits V2 quando habilitado
   - Auto-fix de problemas TypeScript
   - Processamento de arquivos anexados
   - Suporte a menções de outros apps
   - Contexto inteligente de arquivos

4. **Integrações**
   - Integração com Supabase/Neon
   - Suporte a MCP (Model Context Protocol)
   - Validação de contexto de chat

## Passos de Implementação

### 1. Atualizar Schema (src/lib/schemas.ts)

```typescript
// Linha 145
export const ChatModeSchema = z.enum(["build", "ask", "agent", "arquiteto", "chat_builder"]);
export type ChatMode = z.infer<typeof ChatModeSchema>;
```

### 2. Implementar Sistema Prompt (src/prompts/system_prompt.ts)

Adicionar função para obter o system prompt do modo "chat_builder":

```typescript
// Após a linha 548
const CHAT_BUILDER_SYSTEM_PROMPT = BUILD_SYSTEM_PROMPT; // Idêntico ao modo build

// Na função getSystemPromptForChatMode (após linha 543)
if (chatMode === "chat_builder") {
  return CHAT_BUILDER_SYSTEM_PROMPT;
}
```

### 3. Atualizar ChatModeSelector (src/components/ChatModeSelector.tsx)

Adicionar opção "chat_builder" no seletor:

```typescript
// Na função getModeDisplayName (após linha 38)
case "chat_builder":
  return "Builder";

// Adicionar novo SelectItem (após linha 101)
<SelectItem value="chat_builder">
  <div className="flex flex-col items-start">
    <span className="font-medium">Builder</span>
    <span className="text-xs text-muted-foreground">
      Generate and edit code
    </span>
  </div>
</SelectItem>
```

### 4. Atualizar Lógica de Processamento (src/ipc/handlers/chat_stream_handlers.ts)

Garantir que o modo "chat_builder" use a mesma lógica do modo "build":

1. **Na construção do system prompt (linha 583-590)**:
```typescript
chatMode:
  settings.selectedChatMode === "agent"
    ? "build"
    : settings.selectedChatMode, // Já funciona para "chat_builder"
```

2. **Nas verificações de modo (linhas 998, 1121, 1204, 1251, 1423)**:
```typescript
// Substituir verificações como:
settings.selectedChatMode !== "ask" && settings.selectedChatMode !== "arquiteto"

// Por:
settings.selectedChatMode !== "ask" && settings.selectedChatMode !== "arquiteto" && settings.selectedChatMode !== "chat_builder"
```

3. **Na remoção de tags (linha 731-733)**:
```typescript
content:
  settings.selectedChatMode === "ask" || settings.selectedChatMode === "arquiteto" || settings.selectedChatMode === "chat_builder"
    ? removeDyadTags(removeNonEssentialTags(msg.content))
    : removeNonEssentialTags(msg.content),
```

### 5. Testes de Verificação

Verificar se todas as funcionalidades do modo "build" funcionam no modo "chat_builder":

- [ ] Criação de arquivos com `<dyad-write>`
- [ ] Renomeação de arquivos com `<dyad-rename>`
- [ ] Exclusão de arquivos com `<dyad-delete>`
- [ ] Instalação de dependências com `<dyad-add-dependency>`
- [ ] Comandos de rebuild, restart, refresh
- [ ] Execução de scripts
- [ ] Turbo Edits V2 (quando habilitado)
- [ ] Auto-fix de problemas
- [ ] Processamento de anexos
- [ ] Menções de apps
- [ ] Contexto inteligente
- [ ] Integração Supabase/Neon
- [ ] Suporte MCP

## Resumo das Mudanças

1. **Schema**: Adicionar "chat_builder" ao enum ChatModeSchema
2. **Prompt**: Usar o mesmo sistema prompt do modo "build"
3. **UI**: Adicionar opção "Builder" no seletor de modos
4. **Lógica**: Garantir que "chat_builder" seja tratado como "build" em todas as verificações

## Considerações

- O modo "chat_builder" será 100% idêntico ao modo "build" em funcionalidades
- A única diferença será o nome exibido na interface ("Builder" em vez de "Build")
- Todas as integrações e recursos especiais serão mantidos
- O atalho de teclado (Ctrl+.) continuará funcionando para alternar entre os modos