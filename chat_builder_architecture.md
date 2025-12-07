# Arquitetura do Modo "Chat Builder"

## Diagrama de Fluxo

```mermaid
graph TD
    A[Usuário seleciona modo] --> B{Modo selecionado?}
    B -->|build| C[Usa BUILD_SYSTEM_PROMPT]
    B -->|chat_builder| D[Usa CHAT_BUILDER_SYSTEM_PROMPT]
    B -->|ask| E[Usa ASK_MODE_SYSTEM_PROMPT]
    B -->|agent| F[Usa AGENT_MODE_SYSTEM_PROMPT]
    B -->|arquiteto| G[Usa ARQUITETO_MODE_SYSTEM_PROMPT]
    
    C --> H[Processa mensagens]
    D --> H
    E --> I[Sem processamento de código]
    F --> J[Processa com ferramentas MCP]
    G --> I
    
    H --> K[Aplica dyad-write]
    H --> L[Aplica dyad-rename]
    H --> M[Aplica dyad-delete]
    H --> N[Instala dependências]
    H --> O[Executa comandos]
    H --> P[Auto-fix problemas]
    
    K --> Q[Atualiza arquivos]
    L --> Q
    M --> Q
    N --> Q
    O --> Q
    P --> Q
    
    Q --> R[Atualiza preview do app]
```

## Componentes Envolvidos

### 1. Camada de Definição (Schema)
- **Arquivo**: `src/lib/schemas.ts`
- **Função**: Definir os modos disponíveis
- **Mudança**: Adicionar "chat_builder" ao enum

### 2. Camada de Interface (UI)
- **Arquivo**: `src/components/ChatModeSelector.tsx`
- **Função**: Permitir seleção do modo
- **Mudança**: Adicionar opção "Builder" ao seletor

### 3. Camada de Lógica (System Prompts)
- **Arquivo**: `src/prompts/system_prompt.ts`
- **Função**: Definir comportamento do IA para cada modo
- **Mudança**: Criar CHAT_BUILDER_SYSTEM_PROMPT idêntico ao BUILD_SYSTEM_PROMPT

### 4. Camada de Processamento (Handlers)
- **Arquivo**: `src/ipc/handlers/chat_stream_handlers.ts`
- **Função**: Processar mensagens segundo o modo selecionado
- **Mudança**: Tratar "chat_builder" como "build" em todas as verificações

## Mapeamento de Funcionalidades

| Funcionalidade | Modo Build | Modo Chat Builder | Implementação |
|----------------|-------------|-------------------|--------------|
| Criar arquivos | `<dyad-write>` | `<dyad-write>` | Idêntico |
| Renomear arquivos | `<dyad-rename>` | `<dyad-rename>` | Idêntico |
| Excluir arquivos | `<dyad-delete>` | `<dyad-delete>` | Idêntico |
| Instalar pacotes | `<dyad-add-dependency>` | `<dyad-add-dependency>` | Idêntico |
| Comando rebuild | `<dyad-command type="rebuild">` | `<dyad-command type="rebuild">` | Idêntico |
| Comando restart | `<dyad-command type="restart">` | `<dyad-command type="restart">` | Idêntico |
| Comando refresh | `<dyad-command type="refresh">` | `<dyad-command type="refresh">` | Idêntico |
| Executar scripts | `<dyad-command type="run-script">` | `<dyad-command type="run-script">` | Idêntico |
| Turbo Edits V2 | Sim | Sim | Idêntico |
| Auto-fix TypeScript | Sim | Sim | Idêntico |
| Processar anexos | Sim | Sim | Idêntico |
| Menções de apps | Sim | Sim | Idêntico |
| Contexto inteligente | Sim | Sim | Idêntico |
| Integração Supabase | Sim | Sim | Idêntico |
| Suporte MCP | Sim | Sim | Idêntico |

## Fluxo de Implementação

### Fase 1: Definição do Modo
1. Atualizar `ChatModeSchema` para incluir "chat_builder"
2. Criar constante `CHAT_BUILDER_SYSTEM_PROMPT`
3. Adicionar tratamento no `getSystemPromptForChatMode`

### Fase 2: Interface do Usuário
1. Adicionar "Builder" ao `ChatModeSelector`
2. Implementar `getModeDisplayName` para "chat_builder"
3. Adicionar `SelectItem` com descrição apropriada

### Fase 3: Lógica de Processamento
1. Atualizar verificações de modo em `chat_stream_handlers.ts`
2. Garantir tratamento idêntico ao modo "build"
3. Manter todas as integrações existentes

### Fase 4: Testes
1. Verificar todas as funcionalidades
2. Testar integrações
3. Validar experiência do usuário

## Considerações de Compatibilidade

- **Backward Compatibility**: Modo "build" continua funcionando normalmente
- **Settings**: Modo selecionado é persistido automaticamente
- **Keyboard Shortcut**: Atalho Ctrl+. continua funcionando
- **API**: Mudanças são transparentes para o usuário

## Resumo

O modo "chat_builder" será uma réplica exata do modo "build" com:
- Mesmas capacidades de geração e edição de código
- Mesmas integrações com ferramentas externas
- Mesmos recursos avançados (Turbo Edits, Auto-fix, etc.)
- Única diferença: nome exibido na interface ("Builder" vs "Build")