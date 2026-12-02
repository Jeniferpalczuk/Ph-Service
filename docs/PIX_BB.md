# Sincronização Pix Banco do Brasil

Na página Caixa, **Sincronizar Pix BB** consulta todo o histórico disponível para a PH Service na Ética e salva os novos recebimentos. Não há arquivo, favorito ou confirmação adicional por lote. A lista e o total exibidos respeitam o mês selecionado; a consulta percorre todos os meses disponíveis na origem.

O fechamento digitado continua sendo PagBank. Os recebimentos BB são somados separadamente ao saldo e ao faturamento pela data em São Paulo. Não sofrem o desconto manhã/tarde dos acumulados PagBank. Pagamentos cujo documento coincide com o CNPJ da própria conta são salvos fora do caixa; a coluna **Incluir no caixa** permite revisar classificações sem apagar o histórico.

## Conexão verificada

Em 01/12/2026, o cliente público do painel indicou a origem HTTPS `https://vps55350.publiccloud.com.br` e os endpoints utilizados por ele:

- `POST /session` com `user_name` e `password`;
- `GET /user-postos` para verificar a conta autorizada;
- `GET /pix?paginaAtual=...&idPosto=...&filtro=nome&pesquisa=&obs=0` para consultar os recebimentos e sua paginação.

O cliente está em `src/lib/pix/etica.ts`. A consulta real, somente de leitura de recebimentos, retornou 14 registros com 14 identificadores bancários diferentes. Não é uma API pública contratada/documentada pelo fornecedor; mudanças no serviço podem exigir manutenção. Não são usados endpoints de geração de cobranças, edição ou pagamento.

## Configuração do servidor

Variáveis exclusivamente no servidor, sem prefixo NEXT_PUBLIC:

- `PIX_USER`, `PIX_PASS`: acesso à Ética;
- `PIX_POSTO_ID`: conta autorizada da PH Service;
- `PIX_OWNER_USER_ID`: UUID do usuário Supabase proprietário da integração.

O proprietário é obrigatório. Outros usuários autenticados não podem acionar essa conexão compartilhada. O código não usa nome nem user_metadata como autorização. O ID da conta da Ética é conferido na lista autorizada, junto do nome da empresa. O endpoint do provedor é fixo e redirects são recusados para não encaminhar credenciais a outro destino. Tokens ficam apenas em memória durante a consulta; respostas e logs não expõem senhas, tokens ou dados de configuração bancária retornados pelo provedor.

## Banco e implantação

Migrações aplicadas no Supabase do PH Service em 02/12/2026, com RLS ativo verificado. Para configurar outro ambiente, aplicar nesta ordem:

1. `supabase/migrations/20261201190000_pix_bb_import.sql`
2. `supabase/migrations/20261201200000_pix_bb_sync.sql`

A primeira migração cria a tabela e o RLS por proprietário. A segunda adiciona o identificador E2E e a conta da origem, com unicidade por proprietário/conta/E2E. Publicar com as quatro variáveis de ambiente configuradas no servidor. O vínculo local não configura automaticamente a Vercel.

O fluxo anterior de arquivos foi desativado (HTTP 410) para impedir mistura de chaves aproximadas com IDs bancários. Se houver registros antigos sem E2E, a sincronização bloqueia antes de consultar a origem; conciliar esses registros antes de ativar. As migrações não apagam dados existentes.

## Integridade e limites

- Autentica, verifica a empresa e carrega todas as páginas antes de gravar.
- Valida IDs, valores em centavos, datas, conta, quantidade e sequência de páginas. Falhas ou mudança na paginação cancelam a tentativa sem salvar uma parte.
- Usa uma única inserção atômica com conflito pela chave bancária. Repetições e cliques concorrentes não duplicam os mesmos Pix nem sobrescrevem a classificação manual.
- CPF/CNPJ é usado em memória para identificar transferências próprias; não é persistido no PH Service.
- Horários ISO da origem são convertidos explicitamente para America/Sao_Paulo.
- Limite atual: 10.000 recebimentos, 200 páginas e 50 segundos de consulta. Ao ultrapassar, retorna erro e requer ampliação da integração; não anuncia sucesso parcial.
- Importa recebimentos novos. Não concilia automaticamente estornos, exclusões ou alterações retroativas de valores na origem.
- Não existe agendamento contínuo: a sincronização ocorre ao clicar no botão.

## Validação

Testes cobrem leitura multipágina, autenticação, vínculo de proprietário, empresa incorreta, falhas e alterações de paginação, IDs distintos com valores/horários iguais, transferências próprias, repetição concorrente, migração ausente, classificação, fusos e totais BB + PagBank. Os 48 testes, o build e o ESLint passaram; os testes automatizados de gravação usam transporte simulado.

Em 02/12/2026, a validação pelo botão no localhost gravou 14 recebimentos reais no Supabase. Uma segunda sincronização retornou 0 novos e 14 já registrados, mantendo o total de dezembro em R$ 71,00. A integração está funcionando no ambiente local; a publicação do código e a configuração das variáveis na Vercel continuam pendentes.
