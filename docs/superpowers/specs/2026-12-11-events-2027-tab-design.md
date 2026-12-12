# Eventos de 2027 em uma aba nova

Data: 2026-12-11

## Objetivo

Cadastrar e ver os eventos de 2027 pelo admin, em uma aba própria da mesma planilha "Events", sem que o bot semanal, o calendário público e o events-sync deixem de enxergar nenhum ano.

Motivo: 2026 está acabando. A janela do bot semanal é de 30 dias, então ele já olha para janeiro de 2027.

## Fora do escopo

- Criar outra planilha.
- Renomear ou mover a aba `Events` atual (continua sendo 2026).
- Mudar o formato da mensagem semanal ou o gateway.
- Botão no admin para criar o ano seguinte.

## Abordagens consideradas

| Abordagem | Ganho | Custo | Decisão |
|---|---|---|---|
| Mesma aba, filtro por ano | Bots e calendário não mudam | Anos misturados para quem abre a planilha | Recomendada por mim, não escolhida |
| **Aba nova na mesma planilha** | Anos separados; mesmos acessos | Alterar quatro leitores | **Escolhida** |
| Planilha nova | Arquivo isolado por ano | Alterar leitores, novos IDs e acessos todo ano | Descartada |

## Como os programas sabem quais abas ler

Uma linha nova na aba `Settings`:

| key | value |
|---|---|
| `events_tabs` | `2026:0,2027:<gid da aba nova>` |

- Cada item é `ano:gid`. O gid é o número da aba no endereço da planilha.
- Admin, bot semanal, calendário e events-sync leem essa mesma linha.
- Sem a linha (ou vazia), todos se comportam como hoje: só a aba `Events` (gid 0).
- Para 2028: criar a aba e acrescentar `2028:<gid>`. Sem alterar código.

## O que muda

### Admin (`admin-api`, `admin-ui`)
- "Todos os Eventos" ganha abas por ano, abrindo no ano atual (fuso de Los Angeles).
- Listar, editar e mudar status usam o ano da aba aberta.
- Um evento novo vai para a aba do ano da data de início, e a tela muda para esse ano.
- Se não existir aba para o ano da data, o admin recusa e explica.
- Editar um evento não pode mudar o ano dele; o admin recusa e explica.
- O `row_id` (`E-0000`) continua a numeração considerando todas as abas.
- A pré-visualização em Bots > Eventos junta todos os anos.

### Bot semanal (`weekly-announcement-bot`)
- Lê todas as abas de `events_tabs` e junta antes de filtrar pela janela.
- Se alguma aba falhar, não envia mensagem incompleta e registra o erro, como já faz hoje quando a planilha falha.

### Calendário (`church-calendar`, repositório separado)
- Lê todas as abas de `events_tabs` e junta.
- O trabalho parte da `main`, que é o que está publicado. A branch local `feature/redesign-mobile-first` não é tocada.

### events-sync (dentro de `church-calendar`)
- Sincroniza cada aba de `events_tabs` e grava o retorno na própria aba de origem.
- Continua sendo executado manualmente.

## A aba nova

- Nome: `Events 2027`.
- Mesmas colunas e formatação da `Events`.
- Começa com os nove eventos recorrentes que vão até o fim de 2026 (decisão do Rafael: copiar os recorrentes).

| Evento | Regra | Começa em 2027 |
|---|---|---|
| Culto de Sábado (Manhã) | todo sábado | 1/2/2027 |
| Ensaio Coral Orangevale | sábado sim, sábado não | 1/2/2027 (mantém a alternância) |
| Encontro Casais | 1º sábado do mês | 1/2/2027 |
| Liga Jovem | 2º sábado do mês | 1/9/2027 |
| Sábado da Família | 4º sábado do mês | 1/23/2027 |
| Culto de Oração (Zoom) | toda quarta | 1/6/2027 |
| Orchestra Practice (NCC) | 3º sábado do mês | 1/16/2027 |
| Aluguel Igreja Orangevale | último dia do mês | 1/31/2027 |
| Whispering Pines School Doação | último dia do mês | 1/31/2027 |

- Cada cópia: `UNTIL=20271231T235959Z`, sem as exceções (`EXDATE`) de 2026, `row_id` novo, e `event_id`, `checksum`, `last_synced_at` e `last_error` em branco.
- Os demais campos vêm iguais, inclusive `exclude_weekly`, `program_sheet_id` e os dados de arrecadação.
- Não são copiadas as séries pontuais: Career Development Sessions, Mês do Santuário e Semana do Adolescente.
- Os dois eventos de último dia do mês não têm data final em 2026. Para não aparecerem em dobro, as duas linhas originais ganham `UNTIL=20261231T235959Z`. É a única alteração em linhas de 2026.

## Ordem de publicação

1. Publicar o código. Sem a linha em `Settings`, nada muda.
2. Criar a aba `Events 2027` e a linha `events_tabs`.
3. Conferir no admin e na pré-visualização da mensagem.

Publicar no `whatsapp-bots` e no `church-calendar` acontece ao entrar na `main`, e só com a sua autorização.

## Verificação

- Testes automáticos para a leitura de `events_tabs`, o roteamento por ano e a junção das abas.
- Admin testado no navegador sem alterar eventos reais.
- Bot semanal testado gerando a mensagem, sem enviar ao WhatsApp.

## Deixado para quem implementa

Nomes de funções e parâmetros da API, aparência exata das abas de ano e organização dos testes.
