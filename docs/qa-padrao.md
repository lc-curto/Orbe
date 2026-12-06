# Padrão de QA guiado do Orbe

Este é o formato obrigatório para apresentar e conduzir testes manuais de qualquer funcionalidade do Orbe, independentemente do módulo, tipo de alteração ou PR.

O QA deve ser executável por uma pessoa que não participou da implementação. Evitar instruções vagas como «validar se funciona». Cada passo deve indicar a ação concreta e cada resultado esperado deve ser verificável.

## Princípios

1. **Guiado e faseado:** dividir a validação em cenários independentes, agrupados em fases. Apresentar um cenário de cada vez quando houver dependência entre eles.
2. **Dados explícitos:** informar os valores exatos a inserir e os dados de origem necessários. Não exigir que a pessoa deduza valores a partir de exemplos.
3. **Passos atómicos:** cada item do checklist deve corresponder a uma ação clara, numa ordem executável.
4. **Resultados mensuráveis:** especificar o estado, valor, quantidade, registo ou comportamento esperado. Usar tabelas para comparar valores.
5. **Regras negativas:** explicitar também o que não pode acontecer (duplicação, alteração indevida de histórico, lançamento prematuro, efeitos colaterais, etc.), conforme aplicável.
6. **Critérios objetivos:** definir condições concretas de aprovação e reprovação.
7. **Validação por evidências:** pedir capturas, logs ou outros elementos específicos que permitam confirmar o resultado.
8. **Gate entre cenários:** não avançar para o cenário seguinte enquanto o atual não estiver validado. Se falhar, registar o resultado, corrigir e repetir o cenário afetado.
9. **Isolamento:** indicar pré-condições, utilizador, ambiente, seeders e estado inicial. Não presumir que os dados de QA estão presentes.
10. **Segurança:** alertar explicitamente antes de comandos destrutivos e nunca orientar a sua execução em produção ou bases partilhadas.

## Estrutura obrigatória de cada cenário

Usar esta sequência e estes títulos. O conteúdo pode ser adaptado ao contexto, mas não eliminar secções sem justificação.

### Cabeçalho

# QA guiado — [identificador da PR/funcionalidade]

**Fase [n] de [total]**

## [Nome do cenário]

**Objetivo:** descrever o comportamento específico que será confirmado e o limite do teste.

### Valores a inserir

Destacar os valores que a pessoa terá de introduzir durante a execução. Indicar moeda, unidade, formato, datas e outras condições relevantes. Se não houver dados para inserir, escrever «Não se aplica» e indicar o que será selecionado ou consultado.

### Dados do cenário

| Campo | Valor |
|---|---|
| [Entidade/registo] | [Identificador exato] |
| [Valor inicial] | [Valor] |
| [Estado inicial] | [Estado] |
| [Parâmetro relevante] | [Valor] |

A tabela deve conter apenas dados necessários para identificar e executar o cenário. Não inventar dados ausentes: preparar os dados de QA ou assinalar a dependência.

### Checklist de execução

**Execução — 0/N**

- [ ] Passo 1 — ação concreta e localização no sistema.
- [ ] Passo 2 — ação concreta.
- [ ] Passo 3 — introduzir/selecionar o valor exato.
- [ ] Passo N — confirmar ou concluir a operação.

O número total deve corresponder ao número real de itens. Os passos devem ser sequenciais, objetivos e suficientemente detalhados para evitar interpretação.

### Resultado esperado

| Verificação | Esperado |
|---|---|
| [Registo/estado] | [Resultado exato] |
| [Valor antes/depois] | [Valor esperado] |
| [Quantidade/contagem] | [Quantidade esperada] |

Quando houver cálculos, apresentar os valores intermédios relevantes e o total de controlo. Para listas de itens (por exemplo, prestações), detalhar cada item quando isso for necessário para verificar a regra.

**Atenção:** indicar explicitamente os efeitos que não devem ocorrer e as invariantes que precisam de ser preservadas.

### Critérios de aprovação

- [ ] [Condição verificável 1].
- [ ] [Condição verificável 2].
- [ ] [Condição verificável 3].

### Evidências para validação

Indicar exatamente quais capturas, páginas, estados ou logs devem ser enviados/consultados. A evidência deve cobrir o resultado da operação e os locais onde os seus efeitos são refletidos.

### Gate de validação

Declarar se o cenário está **Aprovado**, **Reprovado** ou **Bloqueado**. Só após aprovação explícita se apresenta/libera a fase seguinte. Em caso de reprovação, documentar o esperado versus obtido e repetir o cenário após a correção.

## Organização das fases

- Dividir a funcionalidade em fases que façam sentido para a sua arquitetura e risco. Não forçar quatro fases quando a implementação não justificar essa quantidade.
- Ordenar os cenários por dependência e risco: pré-condições e fluxo principal primeiro; variantes, limites, erros e regressões depois.
- Numerar fases e cenários de forma estável (por exemplo, Fase 1 de 3; Cenário 1 — fluxo principal).
- Indicar no início o número total de fases, quando conhecido. Se a extensão depender dos resultados, declarar que o total é provisório.
- Não misturar múltiplos cenários independentes num único checklist.
- Incluir regressões transversais (desktop/mobile, tema claro/escuro, permissões, acessibilidade, API, persistência) quando forem afetadas pela alteração.

## Regras de condução pelo assistente

1. Começar pelo primeiro cenário e apresentar somente o necessário para executá-lo.
2. Aguardar as evidências solicitadas e comparar com os resultados esperados antes de avançar.
3. Não declarar aprovação com base apenas na conclusão verbal do utilizador quando a funcionalidade exige inspeção visual ou confirmação de dados.
4. Não presumir que uma ação foi persistida só porque a interface mostrou sucesso; verificar as vistas e efeitos relacionados.
5. Distinguir claramente **Aprovado**, **Reprovado** e **Bloqueado**.
6. Se houver divergência, indicar campo, valor esperado, valor observado e impacto; não avançar silenciosamente.
7. Ao terminar, apresentar resumo de cobertura, falhas, evidências e pendências. Não confundir QA manual aprovado com CI aprovado ou PR pronta para merge.

## Modelo curto para copiar

```markdown
# QA guiado — [PR/funcionalidade]

Fase 1 de [N]

## Cenário 1 — [nome]

**Objetivo:** [o que validar]

### Valores a inserir
**[Valor e unidade]** — [campo]

### Dados do cenário
| Campo | Valor |
|---|---|
| [Campo] | [Valor] |

### Checklist de execução
**Execução — 0/[N]**
- [ ] [Ação 1]
- [ ] [Ação 2]
- [ ] [Ação 3]

### Resultado esperado
| Verificação | Esperado |
|---|---|
| [Verificação] | [Valor/estado] |

**Atenção:** [o que não pode acontecer]

### Critérios de aprovação
- [ ] [Critério 1]
- [ ] [Critério 2]

### Evidências para validação
[Capturas, páginas, logs ou dados solicitados]

**Gate:** aguardar validação antes de avançar.
```

## Aplicação

Este padrão aplica-se a todas as futuras PRs e funcionalidades do Orbe: frontend, backend, regras financeiras, integrações, relatórios, configurações, UX/UI, segurança e regressões. A quantidade de fases, campos e verificações varia conforme o escopo; a estrutura e o rigor de validação permanecem.
