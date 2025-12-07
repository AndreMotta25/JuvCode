# Guia de Implementação do Modo "Chat Builder"

## Resumo Executivo

Este guia contém todas as alterações de código necessárias para implementar o modo "chat_builder" com funcionalidades idênticas ao modo "build".

## 1. Atualizar Schema do Chat

### Arquivo: `src/lib/schemas.ts`

```typescript
// Linha 145 - Atualizar o enum ChatModeSchema
export const ChatModeSchema = z.enum(["build", "ask", "agent", "arquiteto", "chat_builder"]);
export type ChatMode = z.infer<typeof ChatModeSchema>;
```

## 2. Implementar System Prompt

### Arquivo: `src/prompts/system_prompt.ts`

```typescript
// Após a linha 346 - Adicionar constante para o modo chat_builder
export const CHAT_BUILDER_SYSTEM_PROMPT = BUILD_SYSTEM_PROMPT;

// Na função getSystemPromptForChatMode (após linha 543) - Adicionar tratamento
export const getSystemPromptForChatMode = ({
  chatMode,
  enableTurboEditsV2,
}: {
  chatMode: ChatMode;
  enableTurboEditsV2: boolean;
}) => {
  if (chatMode === "agent") {
    return AGENT_MODE_SYSTEM_PROMPT;
  }
  if (chatMode === "ask") {
    return ASK_MODE_SYSTEM_PROMPT;
  }
  if (chatMode === "arquiteto") {
    return ARQUITETO_MODE_SYSTEM_PROMPT;
  }
  if (chatMode === "chat_builder") {
    return CHAT_BUILDER_SYSTEM_PROMPT;
  }
  return (
    BUILD_SYSTEM_PROMPT +
    (enableTurboEditsV2 ? TURBO_EDITS_V2_SYSTEM_PROMPT : "")
  );
};
```

## 3. Atualizar Interface do Usuário

### Arquivo: `src/components/ChatModeSelector.tsx`

```typescript
// Na função getModeDisplayName (após linha 38) - Adicionar caso
const getModeDisplayName = (mode: ChatMode) => {
  switch (mode) {
    case "build":
      return "Build";
    case "ask":
      return "Ask";
    case "agent":
      return "Agent";
    case "arquiteto":
      return "Architect";
    case "chat_builder":
      return "Builder";
    default:
      return "Build";
  }
};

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

## 4. Atualizar Lógica de Processamento

### Arquivo: `src/ipc/handlers/chat_stream_handlers.ts`

```typescript
// Linha 731-733 - Atualizar remoção de tags para o histórico
content:
  settings.selectedChatMode === "ask" || 
  settings.selectedChatMode === "arquiteto" || 
  settings.selectedChatMode === "chat_builder"
    ? removeDyadTags(removeNonEssentialTags(msg.content))
    : removeNonEssentialTags(msg.content),

// Linha 998 - Atualizar verificação para dyadDisableFiles
dyadDisableFiles: settings.selectedChatMode === "arquiteto" || settings.selectedChatMode === "chat_builder",

// Linha 1121-1122 - Atualizar verificação para Turbo Edits
if (
  settings.selectedChatMode !== "ask" &&
  settings.selectedChatMode !== "arquiteto" &&
  settings.selectedChatMode !== "chat_builder" &&
  isTurboEditsV2Enabled(settings)
) {

// Linha 1204-1206 - Atualizar verificação para unclosed dyad-write
if (
  !abortController.signal.aborted &&
  settings.selectedChatMode !== "ask" &&
  settings.selectedChatMode !== "arquiteto" &&
  settings.selectedChatMode !== "chat_builder" &&
  hasUnclosedDyadWrite(fullResponse)
) {

// Linha 1251-1253 - Atualizar verificação para auto-fix
if (
  !abortController.signal.aborted &&
  // If there are dependencies, we don't want to auto-fix problems
  // because there's going to be type errors since packages aren't
  // installed yet.
  addDependencies.length === 0 &&
  settings.enableAutoFixProblems &&
  settings.selectedChatMode !== "ask" &&
  settings.selectedChatMode !== "arquiteto" &&
  settings.selectedChatMode !== "chat_builder"
) {

// Linha 1423-1425 - Atualizar verificação para auto approve
if (
  settings.autoApproveChanges &&
  settings.selectedChatMode !== "ask" &&
  settings.selectedChatMode !== "arquiteto" &&
  settings.selectedChatMode !== "chat_builder"
) {
```

## 5. Verificar Compatibilidade

### Testes Manuais Necessários:

1. **Criação de Arquivos**
   - Testar: `<dyad-write path="test.js">console.log("test")</dyad-write>`
   - Esperado: Arquivo criado com sucesso

2. **Renomeação de Arquivos**
   - Testar: `<dyad-rename from="old.js" to="new.js"></dyad-rename>`
   - Esperado: Arquivo renomeado com sucesso

3. **Exclusão de Arquivos**
   - Testar: `<dyad-delete path="test.js"></dyad-delete>`
   - Esperado: Arquivo excluído com sucesso

4. **Instalação de Dependências**
   - Testar: `<dyad-add-dependency packages="react lodash"></dyad-add-dependency>`
   - Esperado: Pacotes instalados com sucesso

5. **Comandos de Aplicação**
   - Testar: `<dyad-command type="rebuild"></dyad-command>`
   - Esperado: App reconstruído com sucesso

6. **Turbo Edits V2**
   - Habilitar: `enableProLazyEditsMode: true, proLazyEditsMode: "v2"`
   - Testar: Edição de arquivo existente
   - Esperado: Edição aplicada com Turbo Edits V2

7. **Auto-fix de Problemas**
   - Habilitar: `enableAutoFixProblems: true`
   - Testar: Código com erro TypeScript
   - Esperado: Problema detectado e corrigido automaticamente

8. **Processamento de Anexos**
   - Testar: Anexar arquivo de imagem ou texto
   - Esperado: Anexo processado e referenciado corretamente

9. **Menções de Apps**
   - Testar: `@app-name referência a outro app`
   - Esperado: Código do app referenciado incluído no contexto

10. **Integração Supabase**
    - Configurar: Projeto Supabase
    - Testar: `$$SUPABASE_CLIENT_CODE$$`
    - Esperado: Código do cliente Supabase injetado corretamente

## 6. Checklist Final de Implementação

- [ ] Schema atualizado com "chat_builder"
- [ ] System prompt implementado
- [ ] UI atualizada com opção "Builder"
- [ ] Lógica de processamento atualizada
- [ ] Todas as verificações de modo atualizadas
- [ ] Testes manuais executados
- [ ] Funcionalidades validadas

## 7. Considerações Finais

1. **Compatibilidade**: O modo "build" original continua funcionando sem alterações
2. **Persistência**: A seleção do modo é salva automaticamente nas configurações
3. **Atalho**: O atalho `Ctrl+.` (ou `Cmd+.` no Mac) continua funcionando
4. **Experiência**: Usuários podem alternar entre os modos livremente

## 8. Possíveis Problemas e Soluções

| Problema | Causa Provável | Solução |
|-----------|----------------|----------|
| Modo "chat_builder" não aparece | Schema não atualizado | Verificar se `ChatModeSchema` foi atualizado |
| Funcionalidades não funcionam | Verificações de modo faltando | Verificar todas as condições em `chat_stream_handlers.ts` |
| System prompt incorreto | Função não atualizada | Verificar `getSystemPromptForChatMode` |
| UI não atualizada | Componente não modificado | Verificar `ChatModeSelector.tsx` |

## Resumo

A implementação do modo "chat_builder" requer alterações em 4 arquivos principais:
1. `src/lib/schemas.ts` - Definição do modo
2. `src/prompts/system_prompt.ts` - Comportamento do IA
3. `src/components/ChatModeSelector.tsx` - Interface do usuário
4. `src/ipc/handlers/chat_stream_handlers.ts` - Lógica de processamento

O resultado será um modo idêntico ao "build" em todas as funcionalidades, com apenas o nome "Builder" exibido na interface.